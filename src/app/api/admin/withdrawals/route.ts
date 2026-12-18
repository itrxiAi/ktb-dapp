import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { TxFlowType } from '@prisma/client';
import { validateBearerToken } from '@/utils/auth';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  const status = req.nextUrl.searchParams.get('status') || undefined;
  const rows = await prisma.transaction.findMany({
    where: { type: TxFlowType.OUT, ...(status ? { status: status as never } : {}) },
    orderBy: { created_at: 'desc' },
    take: 200,
  });
  return NextResponse.json({ data: rows, total: rows.length });
}
