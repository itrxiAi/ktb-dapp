import { NextRequest, NextResponse } from 'next/server';
import { validateBearerToken } from '@/utils/auth';
import { executePoolDeflation, executeTaxConversion, getKeeperStatus, rewardFundingWatch } from '@/tasks/keeper';
import { processMirrorTrading } from '@/tasks/mirrorTrade';
import { apiError } from '@/lib/api';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  return NextResponse.json({ data: await getKeeperStatus() });
}

export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const { action } = await req.json();
    if (action === 'taxConversion') return NextResponse.json({ data: await executeTaxConversion() });
    if (action === 'poolDeflation') return NextResponse.json({ data: await executePoolDeflation() });
    if (action === 'rewardFundingWatch') return NextResponse.json({ data: await rewardFundingWatch() });
    if (action === 'mirrorTrade') return NextResponse.json({ data: await processMirrorTrading() });
    return NextResponse.json({ error: 'invalid action' }, { status: 400 });
  } catch (error) {
    return apiError(error, 400);
  }
}
