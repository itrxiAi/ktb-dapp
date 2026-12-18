import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { TxFlowType } from '@prisma/client';
import { validateBearerToken } from '@/utils/auth';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  const [levels, users, stake, rewards, withdrawals] = await Promise.all([
    prisma.user_info.groupBy({ by: ['team_level'], _count: true }),
    prisma.user_info.count(),
    prisma.stake_order.aggregate({ where: { status: 'ACTIVE' }, _sum: { amount: true } }),
    prisma.reward_flow.groupBy({ by: ['source_type', 'asset'], _sum: { amount: true, amount_usdt: true } }),
    prisma.transaction.groupBy({ by: ['status'], where: { type: TxFlowType.OUT }, _sum: { amount: true }, _count: true }),
  ]);
  return NextResponse.json({
    data: rowsCompat(levels),
    users,
    totalStaked: stake._sum.amount || 0,
    rewards,
    withdrawals,
  });
}

function rowsCompat(levels: { team_level: number; _count: number }[]) {
  return levels.map((row) => ({ level: row.team_level, count: row._count }));
}
