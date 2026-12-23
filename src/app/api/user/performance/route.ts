import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { getCachedRealtimePerformance, realtimeSnapshotForAddress } from '@/lib/performance-calc';

async function performanceResponse(address: string) {
  const normalized = address.toLowerCase();
  const [realtime, history, user] = await Promise.all([
    getCachedRealtimePerformance(),
    prisma.performance_snapshot.findMany({ where: { address: normalized }, orderBy: { created_at: 'desc' }, take: 30 }),
    prisma.user_info.findUnique({ where: { address: normalized }, select: { id: true } }),
  ]);
  const latest = realtime.byAddress.has(normalized) || user
    ? realtimeSnapshotForAddress(realtime, normalized)
    : null;
  return NextResponse.json({ performance: latest?.team_holding_usdt || 0, latest, history });
}

export async function POST(req: NextRequest) {
  try {
    const { walletAddress } = await req.json();
    return await performanceResponse(String(walletAddress || ''));
  } catch (error) {
    return apiError(error, 400);
  }
}

export async function GET(req: NextRequest) {
  try {
    return await performanceResponse(String(req.nextUrl.searchParams.get('address') || ''));
  } catch (error) {
    return apiError(error, 400);
  }
}
