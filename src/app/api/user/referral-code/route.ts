import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError, normalizeAddressParam } from '@/lib/api';

export async function GET(req: NextRequest) {
  try {
    const address = normalizeAddressParam(req.nextUrl.searchParams.get('address'));
    const user = await prisma.user_info.findUnique({ where: { address }, select: { referral_code: true } });
    return NextResponse.json({ referral_code: user?.referral_code || null });
  } catch (error) {
    return apiError(error, 400);
  }
}
