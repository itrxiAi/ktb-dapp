import Decimal from 'decimal.js';
import { TokenType, TxFlowStatus, TxFlowType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { creditOffchainBalance, debitOffchainBalance, getOffchainBalances } from '@/lib/offchain-balance';
import { getKtbTokenAddress, getPairUsdtAddress, getRealUsdtAddress, getWithdrawFeeRatio } from '@/lib/config';
import { CHAIN_CONFIRMATIONS, KTB_DECIMALS, POLYGON_USDT_DECIMALS, SWAP_ORDER_COMPLETED, SWAP_ORDER_FAILED } from '@/constants';
import { isOtcSwapTransactionDescription } from '@/lib/otc-swap';
import {
  broadcastSignedTransaction,
  getLatestBlockNumber,
  chainPublicClient,
  prepareSignedErc20Transfer,
} from '@/lib/chain';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/balance.ts is server-only');
}

export { creditOffchainBalance, debitOffchainBalance, getOffchainBalances };

export function normalizeTokenType(tokenType?: string | null): TokenType {
  return tokenType === TokenType.USDT || tokenType === 'USDT' ? TokenType.USDT : TokenType.KTB;
}

export async function getWithdrawFee(amount: Decimal) {
  return amount.mul(await getWithdrawFeeRatio());
}

export async function requestWithdrawal(params: {
  address: string;
  amount: string | number | Decimal;
  tokenType?: string | null;
  toAddress?: string;
}) {
  const address = params.address.toLowerCase();
  const toAddress = (params.toAddress || address).toLowerCase();
  if (!/^0x[a-fA-F0-9]{40}$/.test(toAddress)) throw new Error('INVALID_ADDRESS');
  const tokenType = normalizeTokenType(params.tokenType);
  const gross = new Decimal(params.amount);
  if (gross.lte(0)) throw new Error('INVALID_AMOUNT');
  const fee = await getWithdrawFee(gross);
  const net = gross.minus(fee);
  if (net.lte(0)) throw new Error('INVALID_AMOUNT');

  return await prisma.$transaction(async (tx) => {
    await debitOffchainBalance({ address, tokenType, amount: gross, tx });
    return await tx.transaction.create({
      data: {
        tx_hash: '',
        from_address: address,
        to_address: toAddress,
        amount: net,
        amount_fee: fee,
        token_type: tokenType,
        type: TxFlowType.OUT,
        status: TxFlowStatus.PENDING,
      },
    });
  });
}

function withdrawalGrossAmount(row: { amount: Decimal; amount_fee: Decimal | null }) {
  return new Decimal(row.amount.toString()).plus(row.amount_fee?.toString() || 0);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function refundUnbroadcastWithdrawal(txId: number, reason: string) {
  const row = await prisma.transaction.findUnique({ where: { id: txId } });
  if (!row || row.type !== TxFlowType.OUT) return false;

  return await prisma.$transaction(async (tx) => {
    const updated = await tx.transaction.updateMany({
      where: {
        id: txId,
        type: TxFlowType.OUT,
        status: { in: [TxFlowStatus.PENDING, TxFlowStatus.SENDING] },
        OR: [{ tx_hash: null }, { tx_hash: '' }],
      },
      data: {
        status: TxFlowStatus.FAILED,
        error: reason,
      },
    });
    if (!updated.count) return false;

    if (isOtcSwapTransactionDescription(row.description)) {
      // OTC deliveries are not backed by an off-chain debit, so a failed delivery
      // must only mark the order for operational follow-up; nothing is refunded internally.
      await tx.swap_order.updateMany({
        where: { transaction_id: txId },
        data: { status: SWAP_ORDER_FAILED },
      });
    } else {
      await creditOffchainBalance({
        address: row.from_address,
        tokenType: row.token_type,
        amount: withdrawalGrossAmount(row),
        tx,
      });
    }
    return true;
  });
}

async function refundRevertedWithdrawal(row: {
  id: number;
  tx_hash: string | null;
  from_address: string;
  token_type: TokenType;
  amount: Decimal;
  amount_fee: Decimal | null;
  description: string | null;
}) {
  if (!row.tx_hash) return false;
  return await prisma.$transaction(async (tx) => {
    const updated = await tx.transaction.updateMany({
      where: {
        id: row.id,
        type: TxFlowType.OUT,
        status: { in: [TxFlowStatus.PENDING, TxFlowStatus.SUBMITTED] },
        tx_hash: row.tx_hash,
      },
      data: {
        status: TxFlowStatus.FAILED,
        error: 'Transaction reverted on-chain',
        confirmed_at: new Date(),
      },
    });
    if (!updated.count) return false;

    if (isOtcSwapTransactionDescription(row.description)) {
      await tx.swap_order.updateMany({
        where: { transaction_id: row.id },
        data: { status: SWAP_ORDER_FAILED },
      });
    } else {
      await creditOffchainBalance({
        address: row.from_address,
        tokenType: row.token_type,
        amount: withdrawalGrossAmount(row),
        tx,
      });
    }
    return true;
  });
}

async function recoverStaleSendingWithdrawals(limit = 20, staleMs = 15 * 60_000) {
  const staleBefore = new Date(Date.now() - staleMs);
  const rows = await prisma.transaction.findMany({
    where: {
      type: TxFlowType.OUT,
      status: TxFlowStatus.SENDING,
      send_started_at: { lt: staleBefore },
      OR: [{ tx_hash: null }, { tx_hash: '' }],
    },
    orderBy: { updated_at: 'asc' },
    take: limit,
  });

  let recovered = 0;
  for (const row of rows) {
    if (await refundUnbroadcastWithdrawal(row.id, 'Withdrawal sender stopped before broadcast')) recovered++;
  }
  return recovered;
}

async function processWithdrawalSendingLocked(limit: number, privateKey: string) {
  const recovered = await recoverStaleSendingWithdrawals();
  const unresolvedSubmitted = await prisma.transaction.findFirst({
    where: {
      type: TxFlowType.OUT,
      status: TxFlowStatus.SUBMITTED,
    },
    orderBy: { submitted_at: 'asc' },
    select: { id: true },
  });
  if (unresolvedSubmitted) {
    return {
      status: 'skipped',
      reason: `withdrawal ${unresolvedSubmitted.id} is still submitted and must reach a chain result before sending newer nonces`,
      recovered,
    };
  }

  const rows = await prisma.transaction.findMany({
    where: {
      type: TxFlowType.OUT,
      status: TxFlowStatus.PENDING,
      OR: [{ tx_hash: null }, { tx_hash: '' }],
    },
    orderBy: { created_at: 'asc' },
    take: limit,
  });

  let sent = 0;
  let failedBeforeBroadcast = 0;
  let uncertain = 0;
  let skipped = 0;
  let nextNonce: number | undefined;

  for (const row of rows) {
    const locked = await prisma.transaction.updateMany({
      where: {
        id: row.id,
        type: TxFlowType.OUT,
        status: TxFlowStatus.PENDING,
        OR: [{ tx_hash: null }, { tx_hash: '' }],
      },
      data: {
        status: TxFlowStatus.SENDING,
        send_started_at: new Date(),
        error: null,
      },
    });
    if (!locked.count) {
      skipped++;
      continue;
    }

    let expectedHash: string | null = null;
    let hashPersisted = false;
    try {
      const tokenAddress =
        row.token_type === TokenType.KTB
          ? await getKtbTokenAddress()
          : row.token_type === TokenType.REAL_USDT
            ? await getRealUsdtAddress()
            : await getPairUsdtAddress();
      const decimals = row.token_type === TokenType.KTB ? KTB_DECIMALS : POLYGON_USDT_DECIMALS;
      const prepared = await prepareSignedErc20Transfer({
        privateKey,
        tokenAddress,
        to: row.to_address || row.from_address,
        amount: new Decimal(row.amount.toString()),
        decimals,
        nonce: nextNonce,
      });
      expectedHash = prepared.hash;

      const persisted = await prisma.transaction.updateMany({
        where: {
          id: row.id,
          type: TxFlowType.OUT,
          status: TxFlowStatus.SENDING,
          OR: [{ tx_hash: null }, { tx_hash: '' }],
        },
        data: {
          status: TxFlowStatus.SUBMITTED,
          tx_hash: prepared.hash,
          sender_nonce: prepared.nonce,
          submitted_at: new Date(),
          error: null,
        },
      });
      if (!persisted.count) throw new Error('WITHDRAWAL_SUBMIT_STATE_CONFLICT');
      hashPersisted = true;

      const broadcastHash = await broadcastSignedTransaction(prepared.serializedTransaction);
      if (broadcastHash.toLowerCase() !== prepared.hash.toLowerCase()) {
        await prisma.transaction.updateMany({
          where: { id: row.id, status: TxFlowStatus.SUBMITTED, tx_hash: prepared.hash },
          data: { error: `Broadcast returned unexpected hash ${broadcastHash}` },
        });
        uncertain++;
        break;
      } else {
        sent++;
        nextNonce = prepared.nonce + 1;
      }
    } catch (error) {
      const message = errorMessage(error);
      if (hashPersisted && expectedHash) {
        await prisma.transaction.updateMany({
          where: { id: row.id, status: TxFlowStatus.SUBMITTED, tx_hash: expectedHash },
          data: { error: `Broadcast result uncertain: ${message}` },
        });
        uncertain++;
        break;
      } else {
        const refunded = await refundUnbroadcastWithdrawal(row.id, message);
        if (refunded) failedBeforeBroadcast++;
        else {
          uncertain++;
          break;
        }
      }
    }
  }

  return { status: 'success', sent, failedBeforeBroadcast, uncertain, skipped, recovered };
}

const WITHDRAWAL_SENDER_ADVISORY_LOCK_KEY = 73192801;

export async function processWithdrawalSending(limit = 20) {
  const privateKey = process.env.WITHDRAW_WALLET_PRIVATE_KEY;
  if (!privateKey) return { status: 'skipped', reason: 'WITHDRAW_WALLET_PRIVATE_KEY not configured' };

  return await prisma.$transaction(async (tx) => {
    const lockRows = await tx.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_xact_lock(${WITHDRAWAL_SENDER_ADVISORY_LOCK_KEY}) AS locked
    `;
    if (!lockRows[0]?.locked) return { status: 'skipped', reason: 'withdrawal sender is already running' };
    return await processWithdrawalSendingLocked(limit, privateKey);
  }, {
    maxWait: 5_000,
    timeout: Math.max(30_000, limit * 10_000),
  });
}

export async function processWithdrawalConfirmations(limit = 50) {
  const rows = await prisma.transaction.findMany({
    where: {
      type: TxFlowType.OUT,
      status: { in: [TxFlowStatus.PENDING, TxFlowStatus.SUBMITTED] },
      AND: [{ tx_hash: { not: null } }, { tx_hash: { not: '' } }],
    },
    orderBy: { updated_at: 'asc' },
    take: limit,
  });

  let confirmed = 0;
  let failed = 0;
  let waiting = 0;
  for (const row of rows) {
    if (!row.tx_hash) continue;
    try {
      const receipt = await chainPublicClient.getTransactionReceipt({ hash: row.tx_hash as `0x${string}` });
      const latest = await getLatestBlockNumber();
      const confirmations = latest >= receipt.blockNumber ? latest - receipt.blockNumber + BigInt(1) : BigInt(0);
      if (confirmations < BigInt(CHAIN_CONFIRMATIONS)) {
        waiting++;
        continue;
      }

      if (receipt.status === 'success') {
        const updatedCount = await prisma.$transaction(async (tx) => {
          const updated = await tx.transaction.updateMany({
            where: {
              id: row.id,
              status: { in: [TxFlowStatus.PENDING, TxFlowStatus.SUBMITTED] },
              tx_hash: row.tx_hash,
            },
            data: {
              status: TxFlowStatus.CONFIRMED,
              confirmed_at: new Date(),
              error: null,
            },
          });
          if (updated.count && isOtcSwapTransactionDescription(row.description)) {
            await tx.swap_order.updateMany({
              where: { transaction_id: row.id },
              data: { status: SWAP_ORDER_COMPLETED },
            });
          }
          return updated.count;
        });
        if (updatedCount) confirmed++;
      } else {
        if (await refundRevertedWithdrawal(row)) failed++;
      }
    } catch {
      waiting++;
    }
  }
  return { status: 'success', confirmed, failed, waiting };
}
