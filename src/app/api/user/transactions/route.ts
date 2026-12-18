import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { TxFlowStatus, TxFlowType } from '@prisma/client';

export async function POST(request: NextRequest) {
  try {
    const { address, cursor = 0, take = 50 } = await request.json();
    const normalized = String(address || '').toLowerCase();
    if (!normalized) return NextResponse.json({ error: 'MISSING_WALLET_ADDRESS' }, { status: 400 });

    const where = {
      from_address: normalized,
      type: TxFlowType.OUT,
      status: { in: [TxFlowStatus.CONFIRMED, TxFlowStatus.PENDING, TxFlowStatus.SENDING, TxFlowStatus.SUBMITTED, TxFlowStatus.FAILED] },
    };
    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip: Number(cursor) || 0,
        take: Math.min(Number(take) || 50, 100),
      }),
      prisma.transaction.count({ where }),
    ]);
    return NextResponse.json({ data: rows, total, nextCursor: (Number(cursor) || 0) + rows.length });
  } catch (error) {
    return apiError(error, 400);
  }
}
