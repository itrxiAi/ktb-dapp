import { NextRequest, NextResponse } from 'next/server';
import { RewardType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

function decimalToString(value: unknown) {
  return value == null ? null : value.toString();
}

export async function POST(request: NextRequest) {
  try {
    const { address, take = 100 } = await request.json();
    const normalized = String(address || '').toLowerCase();
    if (!normalized) return NextResponse.json({ error: 'MISSING_WALLET_ADDRESS' }, { status: 400 });

    const limit = Math.min(Math.max(Number(take) || 50, 1), 100);
    const [rewardRows, staticRows, subscriptions] = await Promise.all([
      // STAKE_REWARD rows are turbo claim events. The earning event itself is the
      // block_reward accrual row, so claim rows are intentionally excluded here.
      prisma.reward_flow.findMany({
        where: {
          user_address: normalized,
          source_type: { not: RewardType.STAKE_REWARD },
        },
        orderBy: { created_at: 'desc' },
        take: limit,
      }),
      prisma.block_reward.findMany({
        where: { user_address: normalized },
        orderBy: { created_at: 'desc' },
        take: limit,
      }),
      prisma.node_subscription.findMany({
        where: { user_address: normalized },
        select: { id: true },
      }),
    ]);

    const subscriptionIds = subscriptions.map((row) => row.id);
    const releaseRows = subscriptionIds.length
      ? await prisma.node_release_log.findMany({
          where: { subscription_id: { in: subscriptionIds } },
          orderBy: { executed_at: 'desc' },
          take: limit,
        })
      : [];

    const records = [
      ...rewardRows.map((row) => ({
        id: `reward-${row.id}`,
        created_at: row.created_at.toISOString(),
        source_type: row.source_type,
        generation: row.generation,
        from_address: row.from_address,
        amount: decimalToString(row.amount),
        amount_usdt: decimalToString(row.amount_usdt),
        asset: row.asset,
        status: row.status,
        tx_hash: row.tx_hash,
      })),
      ...staticRows.map((row) => ({
        id: `static-${row.id}`,
        created_at: row.created_at.toISOString(),
        source_type: 'STATIC',
        generation: null,
        from_address: row.user_address,
        amount: decimalToString(row.amount),
        amount_usdt: null,
        asset: 'KTB',
        status: 'ACCRUED',
        tx_hash: null,
      })),
      ...releaseRows.map((row) => ({
        id: `node-release-${row.id}`,
        created_at: row.executed_at.toISOString(),
        source_type: 'NODE_RELEASE',
        generation: null,
        from_address: normalized,
        amount: decimalToString(row.release_token),
        amount_usdt: decimalToString(row.release_usdt),
        asset: 'KTB',
        status: 'CONFIRMED',
        tx_hash: null,
      })),
    ]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, limit);

    return NextResponse.json({ data: records });
  } catch (error) {
    return apiError(error, 400);
  }
}
