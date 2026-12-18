import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

export async function POST(req: NextRequest) {
  try {
    const { walletAddress, isDirect } = await req.json();
    const address = String(walletAddress || '').toLowerCase();
    if (!address) return NextResponse.json({ error: 'MISSING_WALLET_ADDRESS' }, { status: 400 });
    const user = await prisma.user_info.findUnique({ where: { address }, select: { path: true } });
    const total = isDirect
      ? await prisma.user_info.count({ where: { superior: address } })
      : user?.path
        ? await prisma.user_info.count({ where: { path: { startsWith: `${user.path}.` } } })
        : 0;
    return NextResponse.json({ total, count: total });
  } catch (error) {
    return apiError(error, 400);
  }
}
