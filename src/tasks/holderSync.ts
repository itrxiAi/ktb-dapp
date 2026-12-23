import type { Address } from 'viem';
import prisma from '@/lib/prisma';
import { erc20Abi } from '@/lib/abis';
import {
  chainPublicClient,
  getConfirmedBlockNumber,
  getLatestBlockNumber,
  isConfiguredAddress,
} from '@/lib/chain';
import { getKtbTokenAddress, getNumberConfig } from '@/lib/config';
import { CHAIN_CONFIRMATIONS, ZERO_ADDRESS } from '@/constants';

export const KTB_TOKEN_DEPLOYMENT_BLOCK = 99371429n;
export const HOLDER_SYNC_BLOCK_KEY = 'HOLDER_SYNC_BLOCK';
export const DEFAULT_KTB_TOKEN_ADDRESS = '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39';

// Alchemy free tier caps eth_getLogs at a 10-block span, so chunks must stay within that.
const DEFAULT_CHUNK_SIZE_BLOCKS = 10;
const DEFAULT_BATCH_CHUNKS = 20;
const DEFAULT_CONCURRENCY = 6;
const DEFAULT_MAX_RETRIES = 4;

declare global {
  var holderSyncInFlight: boolean | undefined;
}

export interface TokenTransfer {
  blockNumber: bigint;
  logIndex: number;
  from: Address;
  to: Address;
  value: bigint;
}

export interface TransferScanBatch {
  fromBlock: bigint;
  toBlock: bigint;
  chunkCount: number;
  transfers: TokenTransfer[];
}

export interface TransferScanOptions {
  chunkSizeBlocks?: number;
  batchChunks?: number;
  concurrency?: number;
  maxRetries?: number;
}

interface BlockRange {
  fromBlock: bigint;
  toBlock: bigint;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

async function getScheduleValue(key: string) {
  const row = await prisma.schedule_process.findUnique({ where: { key } });
  return row?.value || null;
}

function parseStoredBlock(value: string | null) {
  if (!value) return null;
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function parseTransferLog(log: {
  args?: unknown;
  blockNumber: bigint | null;
  logIndex: number | null;
}): TokenTransfer {
  const args = (log.args || {}) as { from?: Address; to?: Address; value?: bigint };
  if (log.blockNumber === null || log.logIndex === null) {
    throw new Error('Transfer log is missing block metadata');
  }
  if (!args.from || !args.to || typeof args.value !== 'bigint') {
    throw new Error(`Malformed Transfer log at block ${log.blockNumber}`);
  }
  return {
    blockNumber: log.blockNumber,
    logIndex: log.logIndex,
    from: args.from,
    to: args.to,
    value: args.value,
  };
}

async function getTransferLogsWithRetry(range: BlockRange, tokenAddress: Address, maxRetries: number) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await chainPublicClient.getLogs({
        address: tokenAddress,
        event: erc20Abi[0],
        fromBlock: range.fromBlock,
        toBlock: range.toBlock,
      });
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries) break;
      const backoff = Math.min(5_000, 400 * 2 ** attempt) + Math.floor(Math.random() * 150);
      await sleep(backoff);
    }
  }
  throw new Error(
    `Transfer chunk ${range.fromBlock.toString()}-${range.toBlock.toString()} failed after ${maxRetries + 1} attempts: ${errorMessage(lastError)}`,
  );
}

async function scanTransferChunk(range: BlockRange, tokenAddress: Address, maxRetries: number) {
  const logs = await getTransferLogsWithRetry(range, tokenAddress, maxRetries);
  return logs.map((log) => parseTransferLog(log));
}

async function scanRangesConcurrently(
  ranges: BlockRange[],
  tokenAddress: Address,
  concurrency: number,
  maxRetries: number,
) {
  const results: TokenTransfer[][] = new Array(ranges.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= ranges.length) return;
      results[index] = await scanTransferChunk(ranges[index], tokenAddress, maxRetries);
    }
  }

  const workerCount = Math.min(concurrency, ranges.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function createChunkRanges(fromBlock: bigint, toBlock: bigint, chunkSize: bigint): BlockRange[] {
  const ranges: BlockRange[] = [];
  for (let cursor = fromBlock; cursor <= toBlock; cursor += chunkSize) {
    const chunkEnd = cursor + chunkSize - 1n;
    ranges.push({ fromBlock: cursor, toBlock: chunkEnd < toBlock ? chunkEnd : toBlock });
  }
  return ranges;
}

/**
 * Scans a block range in bounded batches. Every batch consists of small RPC-friendly
 * chunks fetched concurrently, then is handed to onBatch before the next batch starts.
 */
export async function scanTransferEventsBatched(
  tokenAddress: Address,
  fromBlock: bigint,
  toBlock: bigint,
  onBatch: (batch: TransferScanBatch) => Promise<void>,
  options: TransferScanOptions = {},
) {
  if (fromBlock > toBlock) return { batches: 0, chunks: 0, blocks: 0, transfers: 0 };

  const chunkSizeBlocks = clampInteger(options.chunkSizeBlocks ?? DEFAULT_CHUNK_SIZE_BLOCKS, 1, 100);
  const batchChunks = clampInteger(options.batchChunks ?? DEFAULT_BATCH_CHUNKS, 1, 100);
  const concurrency = clampInteger(options.concurrency ?? DEFAULT_CONCURRENCY, 1, 8);
  const maxRetries = clampInteger(options.maxRetries ?? DEFAULT_MAX_RETRIES, 0, 10);
  const chunkSize = BigInt(chunkSizeBlocks);

  let batches = 0;
  let chunks = 0;
  let blocks = 0;
  let transferCount = 0;
  let batchStart = fromBlock;

  while (batchStart <= toBlock) {
    const batchCapacityEnd = batchStart + chunkSize * BigInt(batchChunks) - 1n;
    const batchEnd = batchCapacityEnd < toBlock ? batchCapacityEnd : toBlock;
    const ranges = createChunkRanges(batchStart, batchEnd, chunkSize);
    const chunkResults = await scanRangesConcurrently(ranges, tokenAddress, concurrency, maxRetries);
    const transfers = chunkResults.flat();

    await onBatch({
      fromBlock: batchStart,
      toBlock: batchEnd,
      chunkCount: ranges.length,
      transfers,
    });

    batches += 1;
    chunks += ranges.length;
    blocks += Number(batchEnd - batchStart + 1n);
    transferCount += transfers.length;
    batchStart = batchEnd + 1n;
  }

  return { batches, chunks, blocks, transfers: transferCount };
}

/** Validation/manual helper: scan a range without touching the database. */
export async function scanTransferEventsInRange(
  tokenAddress: Address,
  fromBlock: bigint,
  toBlock: bigint,
  options: TransferScanOptions = {},
) {
  const transfers: TokenTransfer[] = [];
  const summary = await scanTransferEventsBatched(
    tokenAddress,
    fromBlock,
    toBlock,
    async (batch) => {
      transfers.push(...batch.transfers);
    },
    options,
  );
  return { ...summary, transferEvents: transfers };
}

/** Aggregates ERC-20 Transfer events into net raw-wei balance deltas by lower-case address. */
export function aggregateTransferDeltas(transfers: TokenTransfer[]) {
  const deltas = new Map<string, bigint>();
  const addDelta = (address: Address, delta: bigint) => {
    const normalized = address.toLowerCase();
    if (normalized === ZERO_ADDRESS) return;
    const next = (deltas.get(normalized) ?? 0n) + delta;
    if (next === 0n) deltas.delete(normalized);
    else deltas.set(normalized, next);
  };

  for (const transfer of transfers) {
    addDelta(transfer.from, -transfer.value);
    addDelta(transfer.to, transfer.value);
  }
  return deltas;
}

async function persistTransferDeltas(deltas: Map<string, bigint>, batchEnd: bigint) {
  const entries = [...deltas.entries()].filter(([, delta]) => delta !== 0n);
  const addresses = entries.map(([address]) => address);
  let upserted = 0;
  let deleted = 0;

  await prisma.$transaction(async (tx) => {
    const existingRows = addresses.length
      ? await tx.token_holder.findMany({ where: { address: { in: addresses } } })
      : [];
    const existing = new Map(existingRows.map((row) => [row.address, row.balance]));

    for (const [address, delta] of entries) {
      const currentRaw = existing.get(address);
      const current = currentRaw === undefined ? 0n : BigInt(currentRaw);
      const next = current + delta;
      if (next < 0n) {
        throw new Error(`Negative KTB holder balance derived for ${address}; rescan from deployment block`);
      }

      if (next === 0n) {
        if (currentRaw !== undefined) {
          await tx.token_holder.deleteMany({ where: { address } });
          deleted += 1;
        }
        continue;
      }

      await tx.token_holder.upsert({
        where: { address },
        create: { address, balance: next.toString() },
        update: { balance: next.toString() },
      });
      upserted += 1;
    }

    await tx.schedule_process.upsert({
      where: { key: HOLDER_SYNC_BLOCK_KEY },
      create: { key: HOLDER_SYNC_BLOCK_KEY, value: batchEnd.toString() },
      update: { value: batchEnd.toString() },
    });
  }, { maxWait: 10_000, timeout: 60_000 });

  return { upserted, deleted };
}

/**
 * Incrementally mirrors KTB holder balances from confirmed Transfer events.
 * The schedule checkpoint and each batch's holder writes commit in one DB transaction,
 * so a crash or RPC failure never causes already-applied transfers to be counted twice.
 */
export async function runHolderSync() {
  if (global.holderSyncInFlight) {
    return { status: 'skipped', reason: 'already-running' };
  }

  global.holderSyncInFlight = true;
  const startedAt = Date.now();
  try {
    const configuredToken = await getKtbTokenAddress();
    const tokenAddress = (isConfiguredAddress(configuredToken) ? configuredToken : DEFAULT_KTB_TOKEN_ADDRESS).toLowerCase();
    if (!isConfiguredAddress(tokenAddress)) {
      return { status: 'skipped', reason: 'KTB token address not configured' };
    }

    const [latest, chunkSizeBlocks, batchChunks, concurrency, confirmations] = await Promise.all([
      getLatestBlockNumber(),
      getNumberConfig('HOLDER_SYNC_CHUNK_SIZE_BLOCKS', DEFAULT_CHUNK_SIZE_BLOCKS),
      getNumberConfig('HOLDER_SYNC_BATCH_CHUNKS', DEFAULT_BATCH_CHUNKS),
      getNumberConfig('HOLDER_SYNC_CONCURRENCY', DEFAULT_CONCURRENCY),
      getNumberConfig('HOLDER_SYNC_CONFIRMATIONS', CHAIN_CONFIRMATIONS),
    ]);
    const targetBlock = getConfirmedBlockNumber(latest, Math.max(0, Math.floor(confirmations)));
    const storedBlock = parseStoredBlock(await getScheduleValue(HOLDER_SYNC_BLOCK_KEY));
    const deploymentFloor = KTB_TOKEN_DEPLOYMENT_BLOCK - 1n;
    const lastScanned = storedBlock !== null && storedBlock >= deploymentFloor ? storedBlock : deploymentFloor;
    const fromBlock = lastScanned + 1n;

    if (fromBlock > targetBlock) {
      return {
        status: 'up-to-date',
        checkpoint: lastScanned.toString(),
        latestBlock: latest.toString(),
        targetBlock: targetBlock.toString(),
      };
    }

    let holdersUpserted = 0;
    let holdersDeleted = 0;
    const summary = await scanTransferEventsBatched(
      tokenAddress as Address,
      fromBlock,
      targetBlock,
      async (batch) => {
        const deltas = aggregateTransferDeltas(batch.transfers);
        const writeResult = await persistTransferDeltas(deltas, batch.toBlock);
        holdersUpserted += writeResult.upserted;
        holdersDeleted += writeResult.deleted;
      },
      {
        chunkSizeBlocks,
        batchChunks,
        concurrency,
        maxRetries: DEFAULT_MAX_RETRIES,
      },
    );

    return {
      status: 'completed',
      fromBlock: fromBlock.toString(),
      toBlock: targetBlock.toString(),
      latestBlock: latest.toString(),
      elapsedMs: Date.now() - startedAt,
      ...summary,
      holdersUpserted,
      holdersDeleted,
    };
  } finally {
    global.holderSyncInFlight = false;
  }
}
