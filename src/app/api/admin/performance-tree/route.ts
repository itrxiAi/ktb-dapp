import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';

function dec(value: unknown) {
  return value == null ? null : value.toString();
}

async function latestSnapshotMap(addresses: string[]) {
  if (!addresses.length) return new Map<string, { teamHoldingUsdt: string | null; teamSize: number; teamLevel: number }>();
  const rows = await prisma.$queryRaw<
    { address: string; team_holding_usdt: string; team_size: number; team_level: number }[]
  >`
    SELECT DISTINCT ON ("address") "address", "team_holding_usdt", "team_size", "team_level"
    FROM "performance_snapshot"
    WHERE "address" = ANY(${addresses})
    ORDER BY "address", "year" DESC, "month" DESC, "day" DESC
  `;
  return new Map(
    rows.map((row) => [
      row.address,
      { teamHoldingUsdt: dec(row.team_holding_usdt), teamSize: row.team_size, teamLevel: row.team_level },
    ]),
  );
}

/**
 * GET /api/admin/performance-tree?address=0x..
 * 业绩树单个节点：自身业绩指标 + 直推子节点列表（前端逐层懒加载展开）。
 */
export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const address = (req.nextUrl.searchParams.get('address') || '').toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error('INVALID_ADDRESS');

    const user = await prisma.user_info.findUnique({ where: { address }, include: { balance: true } });
    if (!user) throw new Error('USER_NOT_FOUND');

    const children = await prisma.user_info.findMany({
      where: { superior: address },
      select: { address: true, team_level: true, is_valid: true, created_at: true },
      orderBy: { created_at: 'asc' },
    });

    const snapshotMap = await latestSnapshotMap([address, ...children.map((row) => row.address)]);
    const selfSnapshot = snapshotMap.get(address);

    return NextResponse.json({
      data: {
        address: user.address,
        teamLevel: user.team_level,
        isValid: user.is_valid,
        depth: user.depth,
        teamHoldingUsdt: selfSnapshot?.teamHoldingUsdt ?? null,
        teamSize: selfSnapshot?.teamSize ?? 0,
        directCount: children.length,
        children: children.map((row) => ({
          address: row.address,
          teamLevel: row.team_level,
          isValid: row.is_valid,
          teamHoldingUsdt: snapshotMap.get(row.address)?.teamHoldingUsdt ?? null,
        })),
      },
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
