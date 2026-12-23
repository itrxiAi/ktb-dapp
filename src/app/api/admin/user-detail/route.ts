import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';

function dec(value: unknown) {
  return value == null ? null : value.toString();
}

/**
 * GET /api/admin/user-detail?address=0x..
 * 用户详情：推荐祖先链、直推列表、团队规模、余额、最新业绩快照。
 */
export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const address = (req.nextUrl.searchParams.get('address') || '').toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error('INVALID_ADDRESS');

    const user = await prisma.user_info.findUnique({ where: { address }, include: { balance: true } });
    if (!user) throw new Error('USER_NOT_FOUND');

    // path 为点分用户 id 链（root 在前，自己在最后）
    const pathIds = (user.path || '').split('.').filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
    const ancestorIds = pathIds.slice(0, -1);
    const [ancestorRows, directInvitees, teamSize, snapshot] = await Promise.all([
      ancestorIds.length
        ? prisma.user_info.findMany({ where: { id: { in: ancestorIds } }, select: { id: true, address: true, team_level: true, is_valid: true } })
        : Promise.resolve([]),
      prisma.user_info.findMany({
        where: { superior: address },
        select: { address: true, team_level: true, is_valid: true, created_at: true },
        orderBy: { created_at: 'asc' },
      }),
      user.path
        ? prisma.user_info.count({ where: { path: { startsWith: `${user.path}.` } } })
        : Promise.resolve(0),
      prisma.performance_snapshot.findFirst({
        where: { address },
        orderBy: [{ year: 'desc' }, { month: 'desc' }, { day: 'desc' }],
      }),
    ]);
    const ancestorById = new Map(ancestorRows.map((row) => [row.id, row]));
    const ancestors = ancestorIds
      .map((id) => ancestorById.get(id))
      .filter(Boolean)
      .map((row) => ({ address: row!.address, teamLevel: row!.team_level, isValid: row!.is_valid }));

    return NextResponse.json({
      data: {
        user: {
          address: user.address,
          superior: user.superior,
          depth: user.depth,
          teamLevel: user.team_level,
          isValid: user.is_valid,
          blacklist: user.blacklist === true,
          createdAt: user.created_at.toISOString(),
          balance: user.balance
            ? {
                ktb: dec(user.balance.token_points),
                usdt: dec(user.balance.usdt_points),
                lockedKtb: dec(user.balance.token_locked_points),
                stakedKtb: dec(user.balance.token_staked_points),
              }
            : null,
        },
        ancestors,
        directInvitees: directInvitees.map((row) => ({
          address: row.address,
          teamLevel: row.team_level,
          isValid: row.is_valid,
          createdAt: row.created_at.toISOString(),
        })),
        directCount: directInvitees.length,
        teamSize,
        snapshot: snapshot
          ? {
              date: `${snapshot.year}-${String(snapshot.month).padStart(2, '0')}-${String(snapshot.day).padStart(2, '0')}`,
              selfStakeUsdt: dec(snapshot.self_stake_usdt),
              selfNodeUsdt: dec(snapshot.self_node_usdt),
              selfHoldingUsdt: dec(snapshot.self_holding_usdt),
              teamHoldingUsdt: dec(snapshot.team_holding_usdt),
              teamClaimedUsdt: dec(snapshot.team_claimed_usdt),
              teamSize: snapshot.team_size,
              directCount: snapshot.direct_count,
              teamLevel: snapshot.team_level,
            }
          : null,
      },
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
