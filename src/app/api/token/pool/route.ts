import { NextResponse } from 'next/server';
import { readPairReserves } from '@/lib/chain';
import { apiError } from '@/lib/api';

export async function GET() {
  try {
    const reserves = await readPairReserves();
    if (!reserves) {
      return NextResponse.json({ success: true, data: null });
    }
    return NextResponse.json({
      success: true,
      data: {
        ktbReserve: reserves.ktbReserve.toFixed(),
        usdtReserve: reserves.usdtReserve.toFixed(),
      },
    });
  } catch (error) {
    return apiError(error, 500);
  }
}
