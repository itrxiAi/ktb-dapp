import Decimal from 'decimal.js';
import prisma from '@/lib/prisma';

export interface NodePerformanceMetrics {
  userId: number;
  address: string;
  selfNodeUsdt: Decimal;
  directNodeUsdt: Decimal;
  teamNodeUsdt: Decimal;
  directCount: number;
  teamSize: number;
}

export interface NodePerformanceResult {
  byAddress: Map<string, NodePerformanceMetrics>;
  computedAt: Date;
}

/**
 * Realtime node-purchase performance tree, pure USDT terms.
 * Display-only counterpart of the settlement snapshot pipeline: no token price,
 * no staking, no reward logic — just remaining node value aggregated bottom-up.
 */
export async function calculateNodePerformance(): Promise<NodePerformanceResult> {
  const [users, nodeSubscriptions] = await Promise.all([
    prisma.user_info.findMany({
      select: { id: true, address: true, path: true, depth: true },
      orderBy: { id: 'asc' },
    }),
    prisma.node_subscription.findMany({
      where: { status: 'RELEASING' },
      select: { user_address: true, total_value_usdt: true, released_usdt: true },
    }),
  ]);

  const selfNode = new Map<string, Decimal>();
  for (const row of nodeSubscriptions) {
    const key = row.user_address.toLowerCase();
    const remaining = Decimal.max(
      0,
      new Decimal(row.total_value_usdt.toString()).minus(row.released_usdt.toString()),
    );
    selfNode.set(key, (selfNode.get(key) || new Decimal(0)).plus(remaining));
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

  const selfById = new Map<number, Decimal>();
  for (const user of users) {
    selfById.set(user.id, selfNode.get(user.address.toLowerCase()) || new Decimal(0));
  }

  const teamNode = new Map<number, Decimal>();
  const teamSize = new Map<number, number>();
  const directNode = new Map<number, Decimal>();

  const orderedDeepestFirst = [...users].sort((a, b) => b.depth - a.depth);
  for (const user of orderedDeepestFirst) {
    let total = selfById.get(user.id) || new Decimal(0);
    let size = 0;
    let direct = new Decimal(0);
    for (const childId of children.get(user.id) || []) {
      total = total.plus(teamNode.get(childId) || 0);
      size += 1 + (teamSize.get(childId) || 0);
      direct = direct.plus(selfById.get(childId) || 0);
    }
    teamNode.set(user.id, total);
    teamSize.set(user.id, size);
    directNode.set(user.id, direct);
  }

  const byAddress = new Map<string, NodePerformanceMetrics>();
  for (const user of users) {
    const address = user.address.toLowerCase();
    byAddress.set(address, {
      userId: user.id,
      address,
      selfNodeUsdt: selfById.get(user.id) || new Decimal(0),
      directNodeUsdt: directNode.get(user.id) || new Decimal(0),
      teamNodeUsdt: teamNode.get(user.id) || new Decimal(0),
      directCount: (children.get(user.id) || []).length,
      teamSize: teamSize.get(user.id) || 0,
    });
  }

  return { byAddress, computedAt: new Date() };
}

const REALTIME_CACHE_TTL_MS = 30_000;
let cache: { expiresAt: number; result: NodePerformanceResult } | null = null;
let pending: Promise<NodePerformanceResult> | null = null;

export async function getCachedNodePerformance(): Promise<NodePerformanceResult> {
  if (cache && cache.expiresAt > Date.now()) return cache.result;
  if (pending) return pending;

  pending = (async () => {
    const result = await calculateNodePerformance();
    cache = { expiresAt: Date.now() + REALTIME_CACHE_TTL_MS, result };
    return result;
  })();

  try {
    return await pending;
  } finally {
    pending = null;
  }
}
