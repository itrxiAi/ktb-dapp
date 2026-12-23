import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api';
import { createOtcSwapOrder, parseOtcUsdtAmount } from '@/lib/otc-swap';
import { SWAP_BUY } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';

// Backend OTC buy: the signed request only claims an already-confirmed real-USDT
// transfer. KTB is fulfilled asynchronously through the shared OUT transaction pipeline.
export async function POST(req: NextRequest) {
  try {
    const { address, txHash, amount, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    const numericAmount = Number(amount);
    const numericTimestamp = Number(timestamp);
    if (!Number.isFinite(numericAmount)) throw new Error('INVALID_AMOUNT');
    parseOtcUsdtAmount(amount);
    assertTimestampFresh(numericTimestamp);

    const normalizedTxHash = String(txHash || '').toLowerCase();
    const message = await generateOperationHash({
      operationType: SWAP_BUY,
      amount: numericAmount,
      tokenType: 'USDT',
      walletAddress,
      description: normalizedTxHash,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, String(signature || ''), message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const order = await createOtcSwapOrder({
      address: walletAddress,
      txHash: normalizedTxHash,
      amount,
    });
    return NextResponse.json({ success: true, data: order });
  } catch (error) {
    return apiError(error, 400);
  }
}
