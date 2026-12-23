import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';

function dec(value: unknown) {
  return value == null ? null : value.toString();
}

/**
 * GET /api/admin/earnings?address=0x..&date=YYYY-MM-DD
 * 用户某 UTC 日的全部收益流水（reward_flow + 静态质押区块收益 + 节点释放），
 * 并按 source_type/asset 分组汇总，用于对账。
 */
export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const address = (req.nextUrl.searchParams.get('address') || '').toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error('INVALID_ADDRESS');
    const dateParam = req.nextUrl.searchParams.get('date') || '';
    const day = /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? new Date(`${dateParam}T00:00:00Z`)
      : new Date(Date.now() - 24 * 3600 * 1000);
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
    const end = new Date(start.getTime() + 24 * 3600 * 1000);

    const [user, rewardRows, staticRows] = await Promise.all([
      prisma.user_info.findUnique({ where: { address }, include: { balance: true } }),
      prisma.reward_flow.findMany({
        where: { user_address: address, created_at: { gte: start, lt: end } },
        orderBy: { created_at: 'asc' },
      }),
      prisma.block_reward.findMany({
        where: { user_address: address, created_at: { gte: start, lt: end } },
        orderBy: { created_at: 'asc' },
      }),
    ]);

    const subscriptions = await prisma.node_subscription.findMany({
      where: { user_address: address },
      select: { id: true },
    });
    const releaseRows = subscriptions.length
      ? await prisma.node_release_log.findMany({
          where: {
            subscription_id: { in: subscriptions.map((row) => row.id) },
            created_at: { gte: start, lt: end },
          },
          orderBy: { created_at: 'asc' },
        })
      : [];

    const entries = [
      ...rewardRows.map((row) => ({
        id: `reward-${row.id}`,
        rewardFlowId: row.id,
        time: row.created_at.toISOString(),
        sourceType: row.source_type,
        generation: row.generation,
        fromAddress: row.from_address,
        amount: dec(row.amount),
        amountUsdt: dec(row.amount_usdt),
        asset: row.asset,
        status: row.status,
      })),
      ...staticRows.map((row) => ({
        id: `static-${row.id}`,
        rewardFlowId: null,
        time: row.created_at.toISOString(),
        sourceType: 'STATIC',
        generation: null,
        fromAddress: row.user_address,
        amount: dec(row.amount),
        amountUsdt: null,
        asset: 'KTB',
        status: 'ACCRUED',
      })),
      ...releaseRows.map((row) => ({
        id: `release-${row.id}`,
        rewardFlowId: null,
        time: row.created_at.toISOString(),
        sourceType: 'NODE_RELEASE',
        generation: null,
        fromAddress: address,
        amount: dec(row.release_token),
        amountUsdt: dec(row.release_usdt),
        asset: 'KTB',
        status: 'CONFIRMED',
      })),
    ].sort((a, b) => a.time.localeCompare(b.time));

    // 汇总：按 sourceType+asset 聚合
    const summaryMap = new Map<string, { sourceType: string; asset: string; amount: number; amountUsdt: number; count: number }>();
    for (const entry of entries) {
      if (entry.status === 'REFUSED' || entry.status === 'ABORT' || entry.status === 'FAILED') continue;
      const key = `${entry.sourceType}:${entry.asset}`;
      const item = summaryMap.get(key) || { sourceType: entry.sourceType, asset: entry.asset, amount: 0, amountUsdt: 0, count: 0 };
      item.amount += Number(entry.amount || 0);
      item.amountUsdt += Number(entry.amountUsdt || 0);
      item.count++;
      summaryMap.set(key, item);
    }

    return NextResponse.json({
      data: {
        user: user
          ? {
              address: user.address,
              teamLevel: user.team_level,
              isValid: user.is_valid,
              balance: user.balance
                ? { ktb: dec(user.balance.token_points), usdt: dec(user.balance.usdt_points) }
                : null,
            }
          : null,
        date: start.toISOString().slice(0, 10),
        count: entries.length,
        summary: Array.from(summaryMap.values()),
        entries,
      },
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
