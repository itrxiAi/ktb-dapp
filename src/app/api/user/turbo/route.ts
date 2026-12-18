import { NextRequest, NextResponse } from 'next/server';
import { RewardType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError, normalizeAddressParam } from '@/lib/api';

export async function GET(req: NextRequest) {
  try {
    const address = normalizeAddressParam(req.nextUrl.searchParams.get('address'));
    const rewards = await prisma.reward_flow.findMany({
      where: { user_address: address, source_type: RewardType.STAKE_REWARD },
      orderBy: { created_at: 'desc' },
      take: 50,
    });
    return NextResponse.json({ data: rewards });
  } catch (error) {
    return apiError(error, 400);
  }
}
