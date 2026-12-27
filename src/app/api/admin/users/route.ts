import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { setBanStatus, validateBearerToken } from '@/utils/auth';
import { MAX_DIRECT_REFERRALS } from '@/constants';
import { createRootUser, createUserWithReferrer, isEvmAddress, normalizeAddress } from '@/lib/user';
import { ensureUserBalance } from '@/lib/offchain-balance';
import { apiError } from '@/lib/api';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  const search = req.nextUrl.searchParams.get('search')?.toLowerCase() || '';
  const where = search ? { address: { contains: search, mode: 'insensitive' as const } } : undefined;
  const [rows, total] = await Promise.all([
    prisma.user_info.findMany({
      where,
      include: { balance: true },
      orderBy: { created_at: 'desc' },
      take: 200,
    }),
    prisma.user_info.count({ where }),
  ]);

  const addresses = rows.map((row) => row.address);
  const children = addresses.length
    ? await prisma.user_info.findMany({
        where: { superior: { in: addresses } },
        select: {
          address: true,
          superior: true,
          team_level: true,
          is_valid: true,
          created_at: true,
        },
        orderBy: { created_at: 'asc' },
        take: addresses.length * MAX_DIRECT_REFERRALS,
      })
    : [];
  const childrenBySuperior = new Map<string, typeof children>();
  for (const child of children) {
    if (!child.superior) continue;
    const list = childrenBySuperior.get(child.superior) || [];
    list.push(child);
    childrenBySuperior.set(child.superior, list);
  }

  return NextResponse.json({
    data: rows.map((row) => {
      const directSubordinates = childrenBySuperior.get(row.address) || [];
      return {
        ...row,
        directSubordinates,
        directSubordinateCount: directSubordinates.length,
      };
    }),
    total,
  });
}

/**
 * POST /api/admin/users — 管理员建用户（免签名）。
 * body: { address, referrer? }。referrer 缺失时创建为根用户；
 * 幂等：地址已存在返回 exist: true 不报错。供迁移/客服补录用。
 */
export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const body = await req.json();
    const address = normalizeAddress(String(body.address || ''));
    if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
    const referrer = String(body.referrer || '').trim();
    const { user, created } = referrer
      ? await createUserWithReferrer(address, referrer)
      : await createRootUser(address);
    await ensureUserBalance(user.address);
    return NextResponse.json({ success: true, exist: !created, data: user });
  } catch (error) {
    return apiError(error, 400);
  }
}

/**
 * PATCH /api/admin/users — 禁止/恢复用户提现。
 * body: { address, ban }。ban=true 禁止提现，false 恢复。
 * 黑名单目前只在提现链路强制拦截，不影响登录与查询。
 */
export async function PATCH(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const body = await req.json();
    const address = normalizeAddress(String(body.address || ''));
    if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
    const ban = body.ban === true;
    const ok = await setBanStatus(address, ban);
    if (!ok) throw new Error('USER_NOT_FOUND');
    return NextResponse.json({ success: true, data: { address, blacklist: ban } });
  } catch (error) {
    return apiError(error, 400);
  }
}
