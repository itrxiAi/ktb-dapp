import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError, normalizeAddressParam } from '@/lib/api';
import { ensureUserBalance } from '@/lib/offchain-balance';

export async function GET(req: NextRequest) {
  try {
    const address = normalizeAddressParam(req.nextUrl.searchParams.get('address'));
    const user = await prisma.user_info.findUnique({ where: { address } });
    if (!user) {
      return NextResponse.json({
        type: null,
        level: 0,
        team_level: 0,
        is_valid: false,
        performance: 0,
        usdt_points: 0,
        token_points: 0,
        token_locked_points: 0,
        token_staked_points: 0,
        usdt_withdrawable: 0,
        token_withdrawable: 0,
      });
    }

    const [balance, snapshot, superior] = await Promise.all([
      ensureUserBalance(address),
      prisma.performance_snapshot.findFirst({ where: { address }, orderBy: { created_at: 'desc' } }),
      user.superior
        ? prisma.user_info.findUnique({ where: { address: user.superior }, select: { referral_code: true } })
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      ...user,
      type: 'NORMAL',
      level: user.team_level,
      performance: snapshot?.team_holding_usdt || 0,
      snapshot,
      superior_referral_code: superior?.referral_code || null,
      usdt_points: balance.usdt_points,
      token_points: balance.token_points,
      token_locked_points: balance.token_locked_points,
      token_staked_points: balance.token_staked_points,
      stake_reward_cap: balance.stake_reward_cap,
      stake_dynamic_reward_cap: balance.stake_dynamic_reward_cap,
      usdt_withdrawable: balance.usdt_points,
      token_withdrawable: balance.token_points,
      active_percent: 100,
      is_special: false,
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
