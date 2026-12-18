import { NextRequest, NextResponse } from 'next/server';
import { UPDATE_REFERRAL, MAX_TIMESTAMP_GAP_MS } from '@/constants';
import { apiError } from '@/lib/api';
import { bindReferrer } from '@/lib/user';
import { assertTimestampFresh, operationControl, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';

export async function POST(request: NextRequest) {
  try {
    const { walletAddress, referralCode, signature, timestamp } = await request.json();
    assertTimestampFresh(Number(timestamp));
    const message = await generateOperationHash({
      operationType: UPDATE_REFERRAL,
      amount: 0,
      walletAddress,
      description: referralCode,
      timestamp: Number(timestamp),
    });
    const valid = await verifySignature(walletAddress, signature, message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const operationKey = `${walletAddress.toLowerCase()}:${UPDATE_REFERRAL}`;
    if (operationControl.has(operationKey)) return NextResponse.json({ error: 'DUPLICATED_OPERATION' }, { status: 400 });
    operationControl.set(operationKey, true, MAX_TIMESTAMP_GAP_MS);

    const user = await bindReferrer(walletAddress, referralCode);
    return NextResponse.json({ success: true, data: user });
  } catch (error) {
    return apiError(error, 400);
  }
}
