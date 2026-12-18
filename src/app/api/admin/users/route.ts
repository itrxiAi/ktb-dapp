import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  const search = req.nextUrl.searchParams.get('search')?.toLowerCase() || '';
  const rows = await prisma.user_info.findMany({
    where: search ? { address: { contains: search } } : undefined,
    include: { balance: true },
    orderBy: { created_at: 'desc' },
    take: 200,
  });
  return NextResponse.json({ data: rows, total: rows.length });
}
