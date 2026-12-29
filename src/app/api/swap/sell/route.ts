import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api';
import { createOtcSellOrder, parseOtcKtbAmount } from '@/lib/otc-swap';
import { SWAP_SELL } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';

// Backend OTC sell: the signed request claims an already-confirmed KTB transfer
// to the collection wallet. Real USDT is fulfilled asynchronously through the
// shared OUT transaction pipeline, priced at the pool ratio minus the sell fee.
export async function POST(req: NextRequest) {
  try {
    const { address, txHash, amount, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    const numericTimestamp = Number(timestamp);
    // Amount travels as the raw input string end-to-end: KTB has 18 decimals and
    // a JSON number would lose precision, breaking the exact-match chain check.
    const rawAmount = String(amount ?? '').trim();
    parseOtcKtbAmount(rawAmount);
    assertTimestampFresh(numericTimestamp);

    const normalizedTxHash = String(txHash || '').toLowerCase();
    const message = await generateOperationHash({
      operationType: SWAP_SELL,
      amount: rawAmount,
      tokenType: 'KTB',
      walletAddress,
      description: normalizedTxHash,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, String(signature || ''), message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const order = await createOtcSellOrder({
      address: walletAddress,
      txHash: normalizedTxHash,
      amount: rawAmount,
    });
    return NextResponse.json({ success: true, data: order });
  } catch (error) {
    return apiError(error, 400);
  }
}
