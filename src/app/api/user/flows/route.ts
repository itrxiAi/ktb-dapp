import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

export async function POST(request: NextRequest) {
  try {
    const { address, cursor = 0, take = 50 } = await request.json();
    const normalized = String(address || '').toLowerCase();
    if (!normalized) return NextResponse.json({ error: 'MISSING_WALLET_ADDRESS' }, { status: 400 });

    const [rewards, rewardCount] = await Promise.all([
      prisma.reward_flow.findMany({
        where: { user_address: normalized },
        orderBy: { created_at: 'desc' },
        skip: Number(cursor) || 0,
        take: Math.min(Number(take) || 50, 100),
      }),
      prisma.reward_flow.count({ where: { user_address: normalized } }),
    ]);

    return NextResponse.json({ data: rewards, total: rewardCount, nextCursor: (Number(cursor) || 0) + rewards.length });
  } catch (error) {
    return apiError(error, 400);
  }
}
