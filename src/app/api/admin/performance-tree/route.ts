import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';
import { getCachedNodePerformance } from '@/lib/node-performance';

/**
 * GET /api/admin/performance-tree?address=0x..
 * 业绩树单个节点：节点购买业绩（实时、纯U口径）+ 直推子节点列表（前端逐层懒加载展开）。
 * 与结算用业绩快照完全分离，不含质押/代币口径。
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

    const nodePerf = await getCachedNodePerformance();
    const selfMetrics = nodePerf.byAddress.get(address);

    return NextResponse.json({
      data: {
        address: user.address,
        teamLevel: user.team_level,
        isValid: user.is_valid,
        depth: user.depth,
        teamHoldingUsdt: selfMetrics ? selfMetrics.teamNodeUsdt.toString() : null,
        teamSize: selfMetrics?.teamSize ?? 0,
        directCount: children.length,
        children: children.map((row) => ({
          address: row.address,
          teamLevel: row.team_level,
          isValid: row.is_valid,
          teamHoldingUsdt: nodePerf.byAddress.get(row.address)?.teamNodeUsdt.toString() ?? null,
        })),
      },
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
