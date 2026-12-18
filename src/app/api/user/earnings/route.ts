import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { RewardType, TxFlowStatus } from '@prisma/client';

export async function POST(request: NextRequest) {
  try {
    const { address } = await request.json();
    const normalized = String(address || '').toLowerCase();
    if (!normalized) return NextResponse.json({ error: 'MISSING_WALLET_ADDRESS' }, { status: 400 });

    const [rewardGroups, staticAgg, subscriptions] = await Promise.all([
      prisma.reward_flow.groupBy({
        by: ['source_type', 'status', 'asset'],
        where: { user_address: normalized },
        _sum: { amount: true, amount_usdt: true },
      }),
      prisma.block_reward.aggregate({
        where: { user_address: normalized },
        _sum: { amount: true },
      }),
      prisma.node_subscription.findMany({ where: { user_address: normalized }, select: { id: true } }),
    ]);

    const releaseAgg = subscriptions.length
      ? await prisma.node_release_log.aggregate({
          where: { subscription_id: { in: subscriptions.map((item) => item.id) } },
          _sum: { release_token: true, release_usdt: true },
        })
      : { _sum: { release_token: null, release_usdt: null } };

    const rewards = rewardGroups.map((row) => ({
      source_type: row.source_type,
      status: row.status,
      asset: row.asset,
      amount: row._sum.amount || 0,
      amount_usdt: row._sum.amount_usdt || 0,
    }));

    return NextResponse.json({
      data: {
        static: {
          amount: staticAgg._sum.amount || 0,
        },
        generation: rewards.filter((row) => row.source_type === RewardType.GENERATION),
        team: rewards.filter((row) => row.source_type === RewardType.TEAM),
        node_dividend: rewards.filter((row) => row.source_type === RewardType.NODE_DIVIDEND),
        node_release: {
          amount: releaseAgg._sum.release_token || 0,
          amount_usdt: releaseAgg._sum.release_usdt || 0,
        },
        pending: rewards.filter((row) => row.status === TxFlowStatus.PENDING),
      },
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
