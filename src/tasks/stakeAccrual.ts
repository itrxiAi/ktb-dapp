import { StakeStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { settleOrderAccrual } from '@/lib/stake';

// Centralized local accrual: interest is computed off-chain per position-local 6h
// period (see src/lib/stake.ts). No staking indexer, multicall or historical block
// reads are required anymore; the cutoff only bounds which periods have completed.

function utcDayStart(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function currentUtcDayCutoff(date = new Date()) {
  return utcDayStart(date);
}

export async function processStakeAccrualSnapshot(cutoff = currentUtcDayCutoff()) {
  // Never accrue into the future; callers may pass end-of-day cutoffs.
  const at = new Date(Math.min(cutoff.getTime(), Date.now()));

  const orders = await prisma.stake_order.findMany({
    where: { status: StakeStatus.ACTIVE, accrual_finalized: false },
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  if (!orders.length) {
    return { status: 'success', positions: 0, written: 0, skipped: 0, failed: 0, cutoff: at.toISOString() };
  }

  let written = 0;
  let skipped = 0;
  let failed = 0;

  for (const order of orders) {
    try {
      const result = await prisma.$transaction(async (tx) => settleOrderAccrual(order.id, at, tx));
      written += result.written;
      if (!result.written) skipped++;
    } catch (error) {
      console.warn('Failed to accrue stake order', { orderId: order.id, error });
      failed++;
    }
  }

  return {
    status: 'success',
    positions: orders.length,
    written,
    skipped,
    failed,
    cutoff: at.toISOString(),
  };
}
