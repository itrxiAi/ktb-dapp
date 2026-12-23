import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { getCachedRealtimePerformance, realtimeSnapshotForAddress } from '@/lib/performance-calc';

export async function POST(req: NextRequest) {
  try {
    const { walletAddress, isDirect } = await req.json();
    const address = String(walletAddress || '').toLowerCase();
    if (!address) return NextResponse.json({ error: 'MISSING_WALLET_ADDRESS' }, { status: 400 });

    const user = await prisma.user_info.findUnique({ where: { address }, select: { path: true } });
    if (!user?.path) return NextResponse.json({ data: [], total: 0 });

    const [rows, realtime] = await Promise.all([
      prisma.user_info.findMany({
        where: isDirect
          ? { superior: address }
          : { path: { startsWith: `${user.path}.` } },
        include: { balance: true },
        orderBy: { created_at: 'asc' },
        take: 500,
      }),
      getCachedRealtimePerformance(),
    ]);

    return NextResponse.json({
      data: rows.map((row) => ({
        ...row,
        type: 'NORMAL',
        level: row.team_level,
        snapshot: realtimeSnapshotForAddress(realtime, row.address),
      })),
      total: rows.length,
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
