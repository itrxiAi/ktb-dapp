import Decimal from 'decimal.js';
import prisma from '@/lib/prisma';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { TEAM_LINE_HOLDING_THRESHOLDS, VALID_HOLDING_THRESHOLD_USDT } from '@/constants';

interface SnapshotComputation {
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

function utcDateParts(date: Date) {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

export async function processPerformanceSnapshot(date = new Date()) {
  const price = await getTokenPrice();
  if (price.lte(0)) {
    console.warn('Performance snapshot skipped because KTB price is unavailable');
    return { status: 'skipped', reason: 'price unavailable' };
  }

  const users = await prisma.user_info.findMany({
    select: { id: true, address: true, path: true, depth: true },
    orderBy: { id: 'asc' },
  });
  if (!users.length) return { status: 'success', count: 0 };

  const [stakeOrders, nodeSubscriptions, claimedRewards] = await Promise.all([
    prisma.stake_order.findMany({ where: { status: 'ACTIVE' }, select: { user_address: true, amount: true } }),
    prisma.node_subscription.findMany({
      where: { status: 'RELEASING' },
      select: { user_address: true, total_value_usdt: true, released_usdt: true },
    }),
    prisma.stake_order.findMany({ select: { user_address: true, claimed_reward: true } }),
  ]);

  const selfStake = new Map<string, Decimal>();
  for (const row of stakeOrders) {
    const key = row.user_address.toLowerCase();
    selfStake.set(key, (selfStake.get(key) || new Decimal(0)).plus(row.amount.toString()));
  }

  const selfNode = new Map<string, Decimal>();
  for (const row of nodeSubscriptions) {
    const key = row.user_address.toLowerCase();
    const remaining = Decimal.max(0, new Decimal(row.total_value_usdt.toString()).minus(row.released_usdt.toString()));
    selfNode.set(key, (selfNode.get(key) || new Decimal(0)).plus(remaining));
  }

  const selfClaimed = new Map<string, Decimal>();
  for (const row of claimedRewards) {
    const key = row.user_address.toLowerCase();
    selfClaimed.set(key, (selfClaimed.get(key) || new Decimal(0)).plus(new Decimal(row.claimed_reward.toString()).mul(price)));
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

  const computations: SnapshotComputation[] = users.map((user) => {
    const stakeUsdt = selfStakeUsdtById.get(user.id) || new Decimal(0);
    const nodeUsdt = selfNodeUsdtById.get(user.id) || new Decimal(0);
    const selfHolding = selfHoldingById.get(user.id) || new Decimal(0);
    return {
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

  const { year, month, day } = utcDateParts(date);
  await prisma.performance_snapshot.createMany({
    data: computations.map((item) => ({
      address: item.address,
      self_stake_usdt: item.selfStakeUsdt,
      self_node_usdt: item.selfNodeUsdt,
      self_holding_usdt: item.selfHoldingUsdt,
      team_holding_usdt: item.teamHoldingUsdt,
      direct_holding_usdt: item.directHoldingUsdt,
      team_claimed_usdt: item.teamClaimedUsdt,
      team_size: item.teamSize,
      direct_count: item.directCount,
      team_level: item.teamLevel,
      token_price: price,
      year,
      month,
      day,
    })),
    skipDuplicates: true,
  });

  // Batch user_info updates by (team_level, is_valid) group: at most 22 combinations
  // regardless of user count, instead of one UPDATE per user.
  const updateGroups = new Map<string, { teamLevel: number; isValid: boolean; addresses: string[] }>();
  for (const item of computations) {
    const isValid = item.selfHoldingUsdt.gte(VALID_HOLDING_THRESHOLD_USDT);
    const key = `${item.teamLevel}:${isValid}`;
    const group = updateGroups.get(key) || { teamLevel: item.teamLevel, isValid, addresses: [] };
    group.addresses.push(item.address);
    updateGroups.set(key, group);
  }
  for (const group of updateGroups.values()) {
    for (let start = 0; start < group.addresses.length; start += 1000) {
      await prisma.user_info.updateMany({
        where: { address: { in: group.addresses.slice(start, start + 1000) } },
        data: { team_level: group.teamLevel, is_valid: group.isValid },
      });
    }
  }

  return { status: 'success', count: computations.length, price: price.toFixed() };
}
