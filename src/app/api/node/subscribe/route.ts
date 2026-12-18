import { NextRequest, NextResponse } from 'next/server';
import { createNodeSubscription } from '@/lib/node';
import { apiError } from '@/lib/api';
import { NODE_SUBSCRIBE } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';

export async function POST(req: NextRequest) {
  try {
    const { address, txHash, amount, periodDays, timestamp, signature } = await req.json();
    const numericAmount = Number(amount);
    const numericPeriodDays = Number(periodDays);
    const numericTimestamp = Number(timestamp);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) throw new Error('INVALID_AMOUNT');
    assertTimestampFresh(numericTimestamp);

    const normalizedTxHash = String(txHash || '').toLowerCase();
    const description = `${normalizedTxHash}|${numericPeriodDays}`;
    const message = await generateOperationHash({
      operationType: NODE_SUBSCRIBE,
      amount: numericAmount,
      tokenType: 'USDT',
      walletAddress: String(address || ''),
      description,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(String(address || ''), String(signature || ''), message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const subscription = await createNodeSubscription({
      address,
      txHash: normalizedTxHash,
      amount: numericAmount,
      periodDays: numericPeriodDays,
    });
    return NextResponse.json({ success: true, data: subscription });
  } catch (error) {
    return apiError(error, 400);
  }
}
