import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

async function performanceResponse(address: string) {
  const normalized = address.toLowerCase();
  const [latest, history] = await Promise.all([
    prisma.performance_snapshot.findFirst({ where: { address: normalized }, orderBy: { created_at: 'desc' } }),
    prisma.performance_snapshot.findMany({ where: { address: normalized }, orderBy: { created_at: 'desc' }, take: 30 }),
  ]);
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
