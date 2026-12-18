import Decimal from 'decimal.js';
import { Prisma, StakeStatus, StakeType, stake_order } from '@prisma/client';
import prisma from '@/lib/prisma';
import { getNumberConfig } from '@/lib/config';
import {
  STAKE_FIXED_TERM_DAYS,
  STAKE_FLEXIBLE_LOCK_MS,
  STAKE_PERIOD_MS,
  STAKE_PERIODS_PER_YEAR,
  STAKE_REWARD_DECIMALS,
} from '@/constants';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/stake.ts is server-only');
}

// Centralized staking: positions are off-chain ledger rows. Interest accrues per full
// 6h period on (remaining principal + unclaimed reward); unclaimed rewards compound but
// remain rewards. FIXED terms stop accruing at end_at.

const RATE_KEYS: Record<StakeType, { base: string; bonus: string }> = {
  FLEXIBLE: { base: 'STAKE_BASE_APR_FLEXIBLE_BPS', bonus: 'STAKE_BONUS_APR_FLEXIBLE_BPS' },
  FIXED_180: { base: 'STAKE_BASE_APR_FIXED_180_BPS', bonus: 'STAKE_BONUS_APR_FIXED_180_BPS' },
  FIXED_360: { base: 'STAKE_BASE_APR_FIXED_360_BPS', bonus: 'STAKE_BONUS_APR_FIXED_360_BPS' },
};

export function normalizeStakeType(input: unknown): StakeType {
  if (typeof input === 'string') {
    const upper = input.trim().toUpperCase();
    if (upper in StakeType) return upper as StakeType;
    if (upper === '0') return StakeType.FLEXIBLE;
    if (upper === '1') return StakeType.FIXED_180;
    if (upper === '2') return StakeType.FIXED_360;
  }
  if (typeof input === 'number') {
    if (input === 0) return StakeType.FLEXIBLE;
    if (input === 1) return StakeType.FIXED_180;
    if (input === 2) return StakeType.FIXED_360;
  }
  throw new Error('INVALID_STAKE_TYPE');
}

export async function getStakeRateBps(stakeType: StakeType) {
  const keys = RATE_KEYS[stakeType];
  const [base, bonus] = await Promise.all([
    getNumberConfig(keys.base, 0),
    getNumberConfig(keys.bonus, 0),
  ]);
  return { base, bonus, total: base + bonus };
}

export function ratePerPeriod(totalBps: number | string | Decimal) {
  return new Decimal(totalBps).div(10_000).div(STAKE_PERIODS_PER_YEAR);
}

export function floorRewardUnit(value: Decimal) {
  return value.toDecimalPlaces(STAKE_REWARD_DECIMALS, Decimal.ROUND_DOWN);
}

function startMs(order: Pick<stake_order, 'start_at'>) {
  return new Date(order.start_at).getTime();
}

function endMs(order: Pick<stake_order, 'start_at' | 'end_at' | 'stake_type'>) {
  if (order.end_at) return new Date(order.end_at).getTime();
  const days = order.stake_type === StakeType.FIXED_180
    ? STAKE_FIXED_TERM_DAYS.FIXED_180
    : order.stake_type === StakeType.FIXED_360
      ? STAKE_FIXED_TERM_DAYS.FIXED_360
      : 0;
  return days ? startMs(order) + days * 86_400_000 : null;
}

export function maxPeriods(order: Pick<stake_order, 'stake_type'>) {
  if (order.stake_type === StakeType.FIXED_180) return STAKE_FIXED_TERM_DAYS.FIXED_180 * 4;
  if (order.stake_type === StakeType.FIXED_360) return STAKE_FIXED_TERM_DAYS.FIXED_360 * 4;
  return Number.POSITIVE_INFINITY;
}

// Position-local periods: period N completes at start_at + N * 6h. Fixed terms cap at end_at.
export function elapsedPeriods(order: Pick<stake_order, 'start_at' | 'end_at' | 'stake_type'>, at: Date) {
  const start = startMs(order);
  let end = at.getTime();
  const orderEnd = endMs(order);
  if (orderEnd && end > orderEnd) end = orderEnd;
  if (end <= start) return 0;
  return Math.floor((end - start) / STAKE_PERIOD_MS);
}

// Iterative per-period compounding. startUnclaimed is the unclaimed reward at the
// from-period boundary; callers must settle before any principal/claim mutation so the
// stored totals are consistent with that boundary.
export function simulateAccrual(params: {
  principal: Decimal;
  startUnclaimed: Decimal;
  fromPeriod: number;
  toPeriod: number;
  rate: Decimal;
}): Decimal[] {
  const rewards: Decimal[] = [];
  let base = params.principal.plus(params.startUnclaimed);
  for (let period = params.fromPeriod + 1; period <= params.toPeriod; period++) {
    const reward = floorRewardUnit(base.mul(params.rate));
    rewards.push(reward);
    base = base.plus(reward);
  }
  return rewards;
}

function isFixedEndReached(order: Pick<stake_order, 'start_at' | 'end_at' | 'stake_type'>, periods: number) {
  if (order.stake_type === StakeType.FLEXIBLE) return false;
  return periods >= maxPeriods(order);
}

// Redeemable principal at a point in time. FLEXIBLE: everything after a 24h lock.
// FIXED: initial_amount releases linearly over the term; only the released minus
// already-redeemed portion can be redeemed, never more than the remaining principal.
export function redeemablePrincipalAt(
  order: Pick<stake_order, 'stake_type' | 'amount' | 'initial_amount' | 'redeemed_amount' | 'start_at' | 'end_at'>,
  at = new Date()
) {
  const remaining = new Decimal(order.amount.toString());
  if (order.stake_type === StakeType.FLEXIBLE) {
    return at.getTime() - startMs(order) >= STAKE_FLEXIBLE_LOCK_MS ? remaining : new Decimal(0);
  }
  const termPeriods = maxPeriods(order);
  if (!Number.isFinite(termPeriods) || termPeriods <= 0) return remaining;
  const elapsed = Math.min(
    Math.max(Math.floor((at.getTime() - startMs(order)) / STAKE_PERIOD_MS), 0),
    termPeriods
  );
  const initial = new Decimal(order.initial_amount.toString());
  const redeemed = new Decimal(order.redeemed_amount.toString());
  const released = floorRewardUnit(initial.mul(elapsed).div(termPeriods));
  const redeemable = Decimal.max(0, released.minus(redeemed));
  return Decimal.min(remaining, redeemable);
}

type DbClient = Prisma.TransactionClient | typeof prisma;

// Settle one order's accrual up to `at`, writing per-period deltas to block_reward and
// advancing accrual_synced_*. Must be called before any principal or claim mutation.
export async function settleOrderAccrual(orderId: number, at = new Date(), tx?: DbClient) {
  const client = (tx || prisma) as typeof prisma;
  const order = await client.stake_order.findUnique({ where: { id: orderId } });
  if (!order) throw new Error('ORDER_NOT_FOUND');
  const empty = { order, written: 0, accrued: new Decimal(0), settledPeriods: order.accrual_synced_period };
  if (order.status !== StakeStatus.ACTIVE || order.accrual_finalized) return empty;

  const target = Math.min(elapsedPeriods(order, at), maxPeriods(order));
  const synced = order.accrual_synced_period;
  if (target <= synced) return empty;

  const rate = await getStakeRateBps(order.stake_type);
  const perPeriod = ratePerPeriod(rate.total);
  const principal = new Decimal(order.amount.toString());
  const startUnclaimed = new Decimal(order.total_reward.toString()).minus(order.claimed_reward.toString());
  const rewards = simulateAccrual({ principal, startUnclaimed, fromPeriod: synced, toPeriod: target, rate: perPeriod });
  const accrued = rewards.reduce((sum, item) => sum.plus(item), new Decimal(0));
  const finalized = isFixedEndReached(order, target);

  // Optimistic lock on accrual_synced_period serializes concurrent settlers; the
  // loser rolls back before any block_reward row is written.
  const updated = await client.stake_order.updateMany({
    where: { id: order.id, accrual_synced_period: synced },
    data: {
      total_reward: { increment: accrued },
      accrual_synced_total: { increment: accrued },
      accrual_synced_period: target,
      accrual_synced_at: at,
      accrual_finalized: finalized,
    },
  });
  if (!updated.count) throw new Error('ACCRUAL_SYNC_CONFLICT');

  const start = startMs(order);
  const rows = rewards
    .map((reward, index) => ({ reward, period: synced + 1 + index }))
    .filter((row) => row.reward.gt(0))
    .map((row) => ({
      chain_order_id: order.chain_order_id,
      user_address: order.user_address,
      amount: row.reward,
      block_number: 0,
      period_index: row.period,
      created_at: new Date(start + row.period * STAKE_PERIOD_MS),
    }));
  if (rows.length) {
    await client.block_reward.createMany({ data: rows });
  }
  const written = rows.length;

  const refreshed = await client.stake_order.findUnique({ where: { id: order.id } });
  return { order: refreshed || order, written, accrued, settledPeriods: target };
}

export async function settleUserOrders(address: string, at = new Date(), tx?: DbClient) {
  const client = (tx || prisma) as typeof prisma;
  const orders = await client.stake_order.findMany({
    where: { user_address: address.toLowerCase(), status: StakeStatus.ACTIVE, accrual_finalized: false },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  for (const order of orders) {
    await settleOrderAccrual(order.id, at, tx);
  }
}

// Read-only projection of an order at `at` without writing to the database.
export function previewOrder(order: stake_order, at: Date, totalBps: number) {
  const principal = new Decimal(order.amount.toString());
  const claimed = new Decimal(order.claimed_reward.toString());
  let accruedReward = new Decimal(order.total_reward.toString());
  const target = Math.min(elapsedPeriods(order, at), maxPeriods(order));
  const synced = order.accrual_synced_period;

  if (order.status === StakeStatus.ACTIVE && !order.accrual_finalized && target > synced) {
    const rewards = simulateAccrual({
      principal,
      startUnclaimed: accruedReward.minus(claimed),
      fromPeriod: synced,
      toPeriod: target,
      rate: ratePerPeriod(totalBps),
    });
    accruedReward = accruedReward.plus(rewards.reduce((sum, item) => sum.plus(item), new Decimal(0)));
  }

  const unclaimed = Decimal.max(0, accruedReward.minus(claimed));
  const redeemable = order.status === StakeStatus.ACTIVE ? redeemablePrincipalAt(order, at) : new Decimal(0);

  return {
    ...order,
    remainingPrincipal: principal,
    initialAmount: new Decimal(order.initial_amount.toString()),
    redeemedAmount: new Decimal(order.redeemed_amount.toString()),
    accruedReward,
    claimedReward: claimed,
    unclaimedReward: unclaimed,
    redeemablePrincipal: redeemable,
    elapsedPeriods: target,
    settledPeriods: synced,
    canRedeem: order.status === StakeStatus.ACTIVE && redeemable.gt(0),
  };
}
