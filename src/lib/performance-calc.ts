import Decimal from 'decimal.js';
import prisma from '@/lib/prisma';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { TEAM_LINE_HOLDING_THRESHOLDS } from '@/constants';

type DecimalLike = string | number | { toString(): string };

export interface PerformanceUserInput {
  id: number;
  address: string;
  path: string | null;
  depth: number;
}

export interface PerformanceStakeOrderInput {
  user_address: string;
  amount: DecimalLike;
}

export interface PerformanceNodeSubscriptionInput {
  user_address: string;
  total_value_usdt: DecimalLike;
  released_usdt: DecimalLike;
}

export interface PerformanceClaimedRewardInput {
  user_address: string;
  claimed_reward: DecimalLike;
}

export interface PerformanceCalculationInput {
  users: PerformanceUserInput[];
  stakeOrders: PerformanceStakeOrderInput[];
  nodeSubscriptions: PerformanceNodeSubscriptionInput[];
  claimedRewards: PerformanceClaimedRewardInput[];
  price: DecimalLike;
}

export interface PerformanceUserMetrics {
  userId: number;
  address: string;
  selfStakeUsdt: Decimal;
  selfNodeUsdt: Decimal;
  selfHoldingUsdt: Decimal;
  teamHoldingUsdt: Decimal;
  directHoldingUsdt: Decimal;
  teamClaimedUsdt: Decimal;
  teamSize: number;
  directCount: number;
  teamLevel: number;
}

export interface PerformanceCalculationResult {
  price: Decimal;
  computedAt: Date;
  ordered: PerformanceUserMetrics[];
  byAddress: Map<string, PerformanceUserMetrics>;
  byId: Map<number, PerformanceUserMetrics>;
}

export interface RealtimePerformanceSnapshot {
  id: number;
  address: string;
  self_stake_usdt: Decimal;
  self_node_usdt: Decimal;
  self_holding_usdt: Decimal;
  team_holding_usdt: Decimal;
  direct_holding_usdt: Decimal;
  team_claimed_usdt: Decimal;
  team_size: number;
  direct_count: number;
  team_level: number;
  token_price: Decimal;
  year: number;
  month: number;
  day: number;
  created_at: Date;
}

function toDecimal(value: DecimalLike) {
  return new Decimal(value.toString());
}

export function utcDateParts(date: Date) {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/**
 * Pure implementation of the same aggregation historically embedded in the
 * daily snapshot cron. Inputs must already use the cron's row filters:
 * ACTIVE stake orders, RELEASING node subscriptions, and all stake rows for
 * claimed rewards.
 */
export function calculatePerformanceMetrics(input: PerformanceCalculationInput): PerformanceCalculationResult {
  const price = toDecimal(input.price);
  const { users, stakeOrders, nodeSubscriptions, claimedRewards } = input;

  const selfStake = new Map<string, Decimal>();
  for (const row of stakeOrders) {
    const key = row.user_address.toLowerCase();
    selfStake.set(key, (selfStake.get(key) || new Decimal(0)).plus(toDecimal(row.amount)));
  }

  const selfNode = new Map<string, Decimal>();
  for (const row of nodeSubscriptions) {
    const key = row.user_address.toLowerCase();
    const remaining = Decimal.max(0, toDecimal(row.total_value_usdt).minus(toDecimal(row.released_usdt)));
    selfNode.set(key, (selfNode.get(key) || new Decimal(0)).plus(remaining));
  }

  const selfClaimed = new Map<string, Decimal>();
  for (const row of claimedRewards) {
    const key = row.user_address.toLowerCase();
    selfClaimed.set(key, (selfClaimed.get(key) || new Decimal(0)).plus(toDecimal(row.claimed_reward).mul(price)));
  }

  const idSet = new Set(users.map((user) => user.id));
  const children = new Map<number, number[]>();

  for (const user of users) {
    const parts = (user.path || String(user.id)).split('.').map(Number).filter(Number.isFinite);
    const parent = parts.length > 1 ? parts[parts.length - 2] : null;
    if (parent && idSet.has(parent)) {
      const list = children.get(parent) || [];
      list.push(user.id);
      children.set(parent, list);
    }
  }

  const orderedDeepestFirst = [...users].sort((a, b) => b.depth - a.depth);
  const teamHolding = new Map<number, Decimal>();
  const teamClaimed = new Map<number, Decimal>();
  const teamSize = new Map<number, number>();
  const directHolding = new Map<number, Decimal>();

  const selfHoldingById = new Map<number, Decimal>();
  const selfStakeUsdtById = new Map<number, Decimal>();
  const selfNodeUsdtById = new Map<number, Decimal>();

  for (const user of users) {
    const address = user.address.toLowerCase();
    const stakeUsdt = (selfStake.get(address) || new Decimal(0)).mul(price);
    const nodeUsdt = selfNode.get(address) || new Decimal(0);
    const holding = stakeUsdt.plus(nodeUsdt);
    selfStakeUsdtById.set(user.id, stakeUsdt);
    selfNodeUsdtById.set(user.id, nodeUsdt);
    selfHoldingById.set(user.id, holding);
  }

  for (const user of orderedDeepestFirst) {
    let holding = selfHoldingById.get(user.id) || new Decimal(0);
    let claimed = selfClaimed.get(user.address.toLowerCase()) || new Decimal(0);
    let size = 0;
    let direct = new Decimal(0);
    for (const childId of children.get(user.id) || []) {
      holding = holding.plus(teamHolding.get(childId) || 0);
      claimed = claimed.plus(teamClaimed.get(childId) || 0);
      size += 1 + (teamSize.get(childId) || 0);
      direct = direct.plus(selfHoldingById.get(childId) || 0);
    }
    teamHolding.set(user.id, holding);
    teamClaimed.set(user.id, claimed);
    teamSize.set(user.id, size);
    directHolding.set(user.id, direct);
  }

  const levels = new Map<number, number>();
  for (let level = 1; level <= 10; level++) {
    // For level >= 7, precompute each subtree's max level in one bottom-up pass
    // instead of walking every child's subtree per user (O(n) instead of O(n^2) on deep chains).
    let maxLevelInSubtree: Map<number, number> | null = null;
    if (level > 6) {
      maxLevelInSubtree = new Map<number, number>();
      for (const user of orderedDeepestFirst) {
        let maxLevel = levels.get(user.id) || 0;
        for (const childId of children.get(user.id) || []) {
          maxLevel = Math.max(maxLevel, maxLevelInSubtree.get(childId) || 0);
        }
        maxLevelInSubtree.set(user.id, maxLevel);
      }
    }
    for (const user of users) {
      const childIds = children.get(user.id) || [];
      if (childIds.length < 2) continue;
      let qualifiedLines = 0;
      if (level <= 6) {
        const threshold = new Decimal(TEAM_LINE_HOLDING_THRESHOLDS[level]);
        qualifiedLines = childIds.filter((childId) => (teamHolding.get(childId) || new Decimal(0)).gte(threshold)).length;
      } else {
        const required = level - 1;
        qualifiedLines = childIds.filter((childId) => (maxLevelInSubtree!.get(childId) || 0) >= required).length;
      }
      if (qualifiedLines >= 2) levels.set(user.id, level);
    }
  }

  const ordered: PerformanceUserMetrics[] = users.map((user) => {
    const stakeUsdt = selfStakeUsdtById.get(user.id) || new Decimal(0);
    const nodeUsdt = selfNodeUsdtById.get(user.id) || new Decimal(0);
    const selfHolding = selfHoldingById.get(user.id) || new Decimal(0);
    return {
      userId: user.id,
      address: user.address.toLowerCase(),
      selfStakeUsdt: stakeUsdt,
      selfNodeUsdt: nodeUsdt,
      selfHoldingUsdt: selfHolding,
      teamHoldingUsdt: teamHolding.get(user.id) || selfHolding,
      directHoldingUsdt: directHolding.get(user.id) || new Decimal(0),
      teamClaimedUsdt: teamClaimed.get(user.id) || new Decimal(0),
      teamSize: teamSize.get(user.id) || 0,
      directCount: (children.get(user.id) || []).length,
      teamLevel: levels.get(user.id) || 0,
    };
  });

  return {
    price,
    computedAt: new Date(),
    ordered,
    byAddress: new Map(ordered.map((item) => [item.address, item])),
    byId: new Map(ordered.map((item) => [item.userId, item])),
  };
}

/** Loads exactly the rows and price source used by the daily snapshot job. */
export async function loadPerformanceCalculationInput(priceOverride?: DecimalLike): Promise<PerformanceCalculationInput> {
  const price = priceOverride === undefined ? await getTokenPrice() : priceOverride;
  const users = await prisma.user_info.findMany({
    select: { id: true, address: true, path: true, depth: true },
    orderBy: { id: 'asc' },
  });
  if (!users.length) {
    return { users, stakeOrders: [], nodeSubscriptions: [], claimedRewards: [], price };
  }

  const [stakeOrders, nodeSubscriptions, claimedRewards] = await Promise.all([
    prisma.stake_order.findMany({ where: { status: 'ACTIVE' }, select: { user_address: true, amount: true } }),
    prisma.node_subscription.findMany({
      where: { status: 'RELEASING' },
      select: { user_address: true, total_value_usdt: true, released_usdt: true },
    }),
    prisma.stake_order.findMany({ select: { user_address: true, claimed_reward: true } }),
  ]);

  return { users, stakeOrders, nodeSubscriptions, claimedRewards, price };
}

export async function calculateRealtimePerformance() {
  return calculatePerformanceMetrics(await loadPerformanceCalculationInput());
}

const REALTIME_CACHE_TTL_MS = 30_000;
let realtimeCache: { expiresAt: number; result: PerformanceCalculationResult } | null = null;
let realtimePending: Promise<PerformanceCalculationResult> | null = null;

/**
 * Small process-local cache for API requests. Cron calls the uncached loader /
 * calculator above, while concurrent page loads share one in-flight calculation.
 */
export async function getCachedRealtimePerformance() {
  if (realtimeCache && realtimeCache.expiresAt > Date.now()) return realtimeCache.result;
  if (realtimePending) return realtimePending;

  realtimePending = (async () => {
    const result = await calculateRealtimePerformance();
    realtimeCache = { expiresAt: Date.now() + REALTIME_CACHE_TTL_MS, result };
    return result;
  })();

  try {
    return await realtimePending;
  } finally {
    realtimePending = null;
  }
}

export function realtimeSnapshotFromMetrics(
  metrics: PerformanceUserMetrics | null,
  address: string,
  price: Decimal,
  createdAt: Date,
): RealtimePerformanceSnapshot {
  const normalized = address.toLowerCase();
  const { year, month, day } = utcDateParts(createdAt);
  const zero = new Decimal(0);
  return {
    id: 0,
    address: normalized,
    self_stake_usdt: metrics?.selfStakeUsdt || zero,
    self_node_usdt: metrics?.selfNodeUsdt || zero,
    self_holding_usdt: metrics?.selfHoldingUsdt || zero,
    team_holding_usdt: metrics?.teamHoldingUsdt || zero,
    direct_holding_usdt: metrics?.directHoldingUsdt || zero,
    team_claimed_usdt: metrics?.teamClaimedUsdt || zero,
    team_size: metrics?.teamSize || 0,
    direct_count: metrics?.directCount || 0,
    team_level: metrics?.teamLevel || 0,
    token_price: price,
    year,
    month,
    day,
    created_at: createdAt,
  };
}

export function realtimeSnapshotForAddress(calculation: PerformanceCalculationResult, address: string) {
  const normalized = address.toLowerCase();
  return realtimeSnapshotFromMetrics(
    calculation.byAddress.get(normalized) || null,
    normalized,
    calculation.price,
    calculation.computedAt,
  );
}
