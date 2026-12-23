import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { MAX_DIRECT_REFERRALS } from '@/constants';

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
