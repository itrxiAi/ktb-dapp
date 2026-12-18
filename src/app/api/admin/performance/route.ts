import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';

export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const { address, startDate, endDate } = await req.json();
    const normalized = String(address || '').toLowerCase();
    if (!normalized) return NextResponse.json({ error: 'missing address' }, { status: 400 });
    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 86400000);
    const end = endDate ? new Date(endDate) : new Date();
    const rows = await prisma.performance_snapshot.findMany({
      where: { address: normalized, created_at: { gte: start, lte: end } },
      orderBy: { created_at: 'asc' },
    });
    const latest = rows.at(-1) || null;
    return NextResponse.json({
      data: rows,
      summary: {
        teamHoldingUsdt: latest?.team_holding_usdt || 0,
        teamClaimedUsdt: latest?.team_claimed_usdt || 0,
        teamLevel: latest?.team_level || 0,
        teamSize: latest?.team_size || 0,
      },
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
