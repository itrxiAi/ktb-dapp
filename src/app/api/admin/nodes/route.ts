import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;

  const search = req.nextUrl.searchParams.get('search')?.toLowerCase() || '';
  const where = search ? { user_address: { contains: search, mode: 'insensitive' as const } } : undefined;
  const [subscriptions, totals, qualifiedCount, genesisNodes] = await Promise.all([
    prisma.node_subscription.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take: 200,
    }),
    prisma.node_subscription.aggregate({
      where,
      _count: true,
      _sum: {
        invest_usdt: true,
        total_value_usdt: true,
        released_usdt: true,
        claimed_token: true,
      },
    }),
    prisma.genesis_node.aggregate({ _sum: { shares: true } }).then((r) => r._sum.shares ?? 0),
    prisma.genesis_node.findMany({
      orderBy: [{ qualified: 'desc' }, { rank: 'asc' }, { accumulated: 'desc' }],
      take: 200,
    }),
  ]);

  return NextResponse.json({
    data: subscriptions,
    total: totals._count,
    genesisNodes,
    summary: {
      subscriptions: totals._count,
      investUsdt: totals._sum.invest_usdt || 0,
      totalValueUsdt: totals._sum.total_value_usdt || 0,
      releasedUsdt: totals._sum.released_usdt || 0,
      claimedToken: totals._sum.claimed_token || 0,
      qualifiedCount,
    },
  });
}
