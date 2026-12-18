import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { StakeStatus, StakeType } from '@prisma/client';
import { apiError } from '@/lib/api';
import { getStakeRateBps } from '@/lib/stake';
import { getCollectionWalletAddress, getKtbTokenAddress } from '@/lib/config';
import { getTokenPrice } from '@/lib/tokenPriceCandle';

export async function GET() {
  try {
    const [total, byType, reward, activeUsers, collectionWallet, ktbTokenAddress] = await Promise.all([
      prisma.stake_order.aggregate({ where: { status: StakeStatus.ACTIVE }, _sum: { amount: true }, _count: true }),
      prisma.stake_order.groupBy({ by: ['stake_type'], where: { status: StakeStatus.ACTIVE }, _sum: { amount: true }, _count: true }),
      prisma.block_reward.aggregate({ _sum: { amount: true } }),
      prisma.stake_order.groupBy({ by: ['user_address'], where: { status: StakeStatus.ACTIVE } }),
      getCollectionWalletAddress(),
      getKtbTokenAddress(),
    ]);

    const rateEntries = await Promise.all(
      [StakeType.FLEXIBLE, StakeType.FIXED_180, StakeType.FIXED_360].map(async (type) => [type, await getStakeRateBps(type)] as const)
    );
    const rates = Object.fromEntries(rateEntries);

    let tokenPrice: string | null = null;
    try {
      const price = await getTokenPrice();
      if (price.gt(0)) tokenPrice = price.toFixed();
    } catch {
      tokenPrice = null;
    }

    return NextResponse.json({
      totalStaking: total._sum.amount || 0,
      activeOrders: total._count,
      activeUsers: activeUsers.length,
      byType,
      totalBlockRewards: reward._sum.amount || 0,
      rates,
      collectionWallet,
      ktbTokenAddress,
      tokenPrice,
    });
  } catch (error) {
    return apiError(error, 500);
  }
}
