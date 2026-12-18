import Decimal from 'decimal.js';
import { formatUnits, type Address } from 'viem';
import { StakeStatus, StakeType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { erc20Abi, ktbTokenAbi, stakingAbi } from '@/lib/abis';
import {
  getConfirmedBlockNumber,
  getLatestBlockNumber,
  isConfiguredAddress,
  normalizeChainData,
  polygonPublicClient,
} from '@/lib/chain';
import { getCollectionWalletAddress, getKtbTokenAddress, getNumberConfig, getStakingContractAddress, getUsdtTokenAddress } from '@/lib/config';
import { CHAIN_CONFIRMATIONS, KTB_DECIMALS } from '@/constants';

async function getScheduleValue(key: string) {
  const row = await prisma.schedule_process.findUnique({ where: { key } });
  return row?.value || null;
}

async function setScheduleValue(key: string, value: string) {
  await prisma.schedule_process.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

function toDateFromSeconds(value: unknown) {
  const seconds = Number(value || 0);
  return seconds > 0 ? new Date(seconds * 1000) : new Date();
}

function mapStakeType(value: unknown): StakeType {
  const numeric = Number(value);
  if (numeric === 1) return StakeType.FIXED_180;
  if (numeric === 2) return StakeType.FIXED_360;
  return StakeType.FLEXIBLE;
}

async function insertChainEvent(params: {
  txHash: string;
  logIndex: number;
  blockNumber: number;
  contract: string;
  eventName: string;
  userAddress?: string | null;
  data: unknown;
}) {
  try {
    await prisma.chain_event.create({
      data: {
        tx_hash: params.txHash.toLowerCase(),
        log_index: params.logIndex,
        block_number: params.blockNumber,
        contract: params.contract,
        event_name: params.eventName,
        user_address: params.userAddress?.toLowerCase() || null,
        data: normalizeChainData(params.data) as object,
      },
    });
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return false;
    throw error;
  }
}

async function processStakingEvent(eventName: string, args: Record<string, unknown>, blockNumber: number) {
  const orderId = args.positionId?.toString();
  if (!orderId) return;
  const user = typeof args.owner === 'string' ? args.owner.toLowerCase() : typeof args.from === 'string' ? args.from.toLowerCase() : null;
  const amountDecimal = new Decimal(formatUnits(BigInt(args.amount?.toString() || 0), KTB_DECIMALS));

  if (eventName === 'Staked' && user) {
    const stakeType = mapStakeType(args.stakeType);
    const startAt = toDateFromSeconds(args.startTime);
    const termDays = stakeType === StakeType.FIXED_180 ? 180 : stakeType === StakeType.FIXED_360 ? 360 : 0;
    await prisma.stake_order.upsert({
      where: { chain_order_id: orderId },
      create: {
        chain_order_id: orderId,
        user_address: user,
        stake_type: stakeType,
        amount: amountDecimal,
        start_at: startAt,
        end_at: termDays ? new Date(startAt.getTime() + termDays * 86400_000) : null,
        status: StakeStatus.ACTIVE,
      },
      update: {
        user_address: user,
        stake_type: stakeType,
        amount: amountDecimal,
        status: StakeStatus.ACTIVE,
      },
    });
    return;
  }

  if (eventName === 'RewardClaimed') {
    await prisma.stake_order.updateMany({
      where: { chain_order_id: orderId },
      data: { claimed_reward: { increment: amountDecimal } },
    });
    return;
  }

  if (eventName === 'PrincipalRedeemed') {
    await prisma.stake_order.updateMany({
      where: { chain_order_id: orderId },
      data: { amount: { decrement: amountDecimal } },
    });
    return;
  }

  if (eventName === 'PositionClosed') {
    await prisma.stake_order.updateMany({
      where: { chain_order_id: orderId },
      data: { status: StakeStatus.CLOSED },
    });
    return;
  }

  if (eventName === 'PositionTransferred' && typeof args.to === 'string') {
    await prisma.stake_order.updateMany({
      where: { chain_order_id: orderId },
      data: { user_address: args.to.toLowerCase() },
    });
  }
}

async function scanStakingEvents(fromBlock: bigint, toBlock: bigint) {
  const stakingAddress = await getStakingContractAddress();
  if (!isConfiguredAddress(stakingAddress) || fromBlock > toBlock) return { scanned: 0, derived: 0 };

  const events = stakingAbi.filter((item) => item.type === 'event');
  const logs = await polygonPublicClient.getLogs({
    address: stakingAddress as Address,
    events,
    fromBlock,
    toBlock,
  });

  let derived = 0;
  for (const log of logs) {
    const args = (log.args || {}) as Record<string, unknown>;
    const userAddress = typeof args.owner === 'string' ? args.owner : typeof args.from === 'string' ? args.from : null;
    const inserted = await insertChainEvent({
      txHash: log.transactionHash,
      logIndex: log.logIndex,
      blockNumber: Number(log.blockNumber),
      contract: 'staking',
      eventName: log.eventName || 'Unknown',
      userAddress,
      data: args,
    });
    if (inserted) {
      await processStakingEvent(log.eventName || '', args, Number(log.blockNumber));
      derived++;
    }
  }
  return { scanned: logs.length, derived };
}


const INDEXED_KTB_CUSTOM_EVENTS = new Set([
  'PairUpdated',
  'FeeExemptUpdated',
  'TaxUpdated',
  'TaxWalletUpdated',
  'TaxAdminUpdated',
  'BurnerUpdated',
  'PoolBurned',
]);

async function scanKtbTokenEvents(tokenAddress: string, collectionWallet: string, fromBlock: bigint, toBlock: bigint) {
  if (!isConfiguredAddress(tokenAddress) || fromBlock > toBlock) return { scanned: 0, derived: 0 };
  const customEvents = ktbTokenAbi.filter((item) => item.type === 'event' && INDEXED_KTB_CUSTOM_EVENTS.has(item.name));
  const customLogs = customEvents.length ? await polygonPublicClient.getLogs({
    address: tokenAddress as Address,
    events: customEvents,
    fromBlock,
    toBlock,
  }) : [];

  const collectionLogs = isConfiguredAddress(collectionWallet) ? await polygonPublicClient.getLogs({
    address: tokenAddress as Address,
    event: erc20Abi[0],
    args: { to: collectionWallet as Address },
    fromBlock,
    toBlock,
  }) : [];

  const logs = [...customLogs, ...collectionLogs].sort((a, b) => {
    if (a.blockNumber !== b.blockNumber) return a.blockNumber < b.blockNumber ? -1 : 1;
    return a.logIndex - b.logIndex;
  });

  for (const log of logs) {
    const args = (log.args || {}) as Record<string, unknown>;
    const userAddress =
      typeof args.owner === 'string' ? args.owner :
      typeof args.to === 'string' ? args.to :
      typeof args.from === 'string' ? args.from :
      typeof args.account === 'string' ? args.account :
      typeof args.pair === 'string' ? args.pair :
      typeof args.funder === 'string' ? args.funder : null;
    await insertChainEvent({
      txHash: log.transactionHash,
      logIndex: log.logIndex,
      blockNumber: Number(log.blockNumber),
      contract: 'token',
      eventName: log.eventName || 'Unknown',
      userAddress,
      data: args,
    });
  }
  return { scanned: logs.length, derived: 0 };
}

async function scanTokenTransfers(contractKey: 'token' | 'usdt_collection', tokenAddress: string, fromBlock: bigint, toBlock: bigint, filterTo?: string) {
  if (!isConfiguredAddress(tokenAddress) || fromBlock > toBlock) return { scanned: 0, derived: 0 };
  const transferEvent = erc20Abi[0];
  const logs = await polygonPublicClient.getLogs({
    address: tokenAddress as Address,
    event: transferEvent,
    args: filterTo && isConfiguredAddress(filterTo) ? { to: filterTo as Address } : undefined,
    fromBlock,
    toBlock,
  });

  for (const log of logs) {
    const args = (log.args || {}) as Record<string, unknown>;
    await insertChainEvent({
      txHash: log.transactionHash,
      logIndex: log.logIndex,
      blockNumber: Number(log.blockNumber),
      contract: contractKey,
      eventName: 'Transfer',
      userAddress: typeof args.to === 'string' ? args.to : null,
      data: args,
    });
  }
  return { scanned: logs.length, derived: 0 };
}

export async function runIndexer() {
  const latest = await getLatestBlockNumber();
  const confirmed = getConfirmedBlockNumber(latest, CHAIN_CONFIRMATIONS);
  const startBlock = BigInt(await getNumberConfig('INDEXER_START_BLOCK', Number(process.env.INDEXER_START_BLOCK || 0)));
  const maxRange = BigInt(await getNumberConfig('INDEXER_MAX_BLOCK_RANGE', 2_000));
  const keys = ['staking', 'token', 'usdt_collection'];
  const results: Record<string, unknown> = {};

  for (const key of keys) {
    const scheduleKey = `indexer:${key}:block`;
    const stored = await getScheduleValue(scheduleKey);
    const last = stored ? BigInt(stored) : startBlock;
    const from = last > BigInt(0) ? last + BigInt(1) : BigInt(0);
    if (from > confirmed) {
      results[key] = { status: 'up-to-date' };
      continue;
    }
    const to = from + maxRange - BigInt(1) < confirmed ? from + maxRange - BigInt(1) : confirmed;

    let result = { scanned: 0, derived: 0 };
    if (key === 'staking') {
      result = await scanStakingEvents(from, to);
    } else if (key === 'token') {
      result = await scanKtbTokenEvents(await getKtbTokenAddress(), await getCollectionWalletAddress(), from, to);
    } else {
      result = await scanTokenTransfers('usdt_collection', await getUsdtTokenAddress(), from, to, await getCollectionWalletAddress());
    }

    await setScheduleValue(scheduleKey, to.toString());
    results[key] = { ...result, fromBlock: from.toString(), toBlock: to.toString() };
  }

  return results;
}

export async function rebuildStakeMirrorFromChainEvents() {
  await prisma.stake_order.deleteMany();
  const events = await prisma.chain_event.findMany({
    where: { contract: 'staking' },
    orderBy: [{ block_number: 'asc' }, { log_index: 'asc' }],
  });

  for (const event of events) {
    await processStakingEvent(event.event_name, event.data as Record<string, unknown>, event.block_number);
  }
  return { replayed: events.length };
}

export async function rollbackChainEventsFromBlock(blockNumber: number) {
  const events = await prisma.chain_event.deleteMany({ where: { block_number: { gte: blockNumber } } });
  const rebuilt = await rebuildStakeMirrorFromChainEvents();
  for (const key of ['staking', 'token', 'usdt_collection']) {
    await setScheduleValue(`indexer:${key}:block`, String(Math.max(0, blockNumber - 1)));
  }
  return { deletedEvents: events.count, replayedStakingEvents: rebuilt.replayed };
}

export async function reconcileStakeMirror() {
  const stakingAddress = await getStakingContractAddress();
  if (!isConfiguredAddress(stakingAddress)) return { status: 'skipped', reason: 'staking address not configured' };

  try {
    const totalStaked = await polygonPublicClient.readContract({
      address: stakingAddress as Address,
      abi: stakingAbi,
      functionName: 'totalStakedPrincipal',
    });
    const mirror = await prisma.stake_order.aggregate({
      where: { status: StakeStatus.ACTIVE },
      _sum: { amount: true },
    });
    const chainAmount = new Decimal(formatUnits(totalStaked, KTB_DECIMALS));
    const mirrorAmount = new Decimal(mirror._sum.amount?.toString() || 0);
    const diff = chainAmount.minus(mirrorAmount).abs();
    const result = {
      status: diff.lte(chainAmount.mul('0.001')) ? 'ok' : 'warning',
      chainTotalStaked: chainAmount.toFixed(),
      mirrorTotalStaked: mirrorAmount.toFixed(),
      diff: diff.toFixed(),
    };
    if (result.status === 'warning') console.warn('Stake mirror reconciliation warning:', result);
    return result;
  } catch (error) {
    console.warn('Stake reconciliation skipped:', error);
    return { status: 'skipped', reason: error instanceof Error ? error.message : String(error) };
  }
}
