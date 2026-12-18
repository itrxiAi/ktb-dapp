import { NextRequest, NextResponse } from 'next/server';
import { getNodeOverview } from '@/lib/node';
import { apiError } from '@/lib/api';

export async function GET(req: NextRequest) {
  try {
    const overview = await getNodeOverview(req.nextUrl.searchParams.get('address') || undefined);
    return NextResponse.json({ success: true, data: overview });
  } catch (error) {
    return apiError(error, 400);
  }
}
