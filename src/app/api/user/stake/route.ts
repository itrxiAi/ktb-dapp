import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { StakeStatus, StakeType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError, normalizeAddressParam } from '@/lib/api';
import { getStakeRateBps, previewOrder } from '@/lib/stake';

export async function GET(req: NextRequest) {
  try {
    const address = normalizeAddressParam(req.nextUrl.searchParams.get('address'));
    const [orders, rewards] = await Promise.all([
      prisma.stake_order.findMany({ where: { user_address: address }, orderBy: { created_at: 'desc' }, take: 100 }),
      prisma.block_reward.findMany({ where: { user_address: address }, orderBy: { created_at: 'desc' }, take: 100 }),
    ]);

    const rateEntries = await Promise.all(
      [StakeType.FLEXIBLE, StakeType.FIXED_180, StakeType.FIXED_360].map(async (type) => [type, await getStakeRateBps(type)] as const)
    );
    const rateByType = new Map(rateEntries.map(([type, rate]) => [type, rate.total]));

    // Read-only preview at the current time; nothing is written back to the database.
    const now = new Date();
    const enriched = orders.map((order) => previewOrder(order, now, rateByType.get(order.stake_type) || 0));

    const summary = enriched.reduce(
      (acc, order) => {
        if (order.status === StakeStatus.ACTIVE) {
          acc.activeStaked = acc.activeStaked.plus(order.remainingPrincipal);
          acc.totalRedeemable = acc.totalRedeemable.plus(order.redeemablePrincipal);
        }
        acc.totalUnclaimed = acc.totalUnclaimed.plus(order.unclaimedReward);
        acc.totalClaimed = acc.totalClaimed.plus(order.claimedReward);
        return acc;
      },
      {
        activeStaked: new Decimal(0),
        totalUnclaimed: new Decimal(0),
        totalClaimed: new Decimal(0),
        totalRedeemable: new Decimal(0),
      }
    );

    return NextResponse.json({ data: { orders: enriched, rewards, summary } });
  } catch (error) {
    return apiError(error, 400);
  }
}
