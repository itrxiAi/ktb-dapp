import { NextRequest, NextResponse } from 'next/server';
import { requestWithdrawal } from '@/lib/balance';
import { apiError } from '@/lib/api';
import { ErrorCode } from '@/lib/errors';
import { MAX_TIMESTAMP_GAP_MS, WITHDRAW_OPERATION } from '@/constants';
import { assertTimestampFresh, isInBlacklist, operationControl, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';
import { isEvmAddress } from '@/lib/user';

export async function POST(req: NextRequest) {
  try {
    const { amount, walletAddress, timestamp, signature, description, tokenType } = await req.json();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: ErrorCode.INVALID_AMOUNT }, { status: 400 });
    }
    assertTimestampFresh(Number(timestamp));

    const message = await generateOperationHash({
      operationType: WITHDRAW_OPERATION,
      amount: numericAmount,
      tokenType,
      walletAddress,
      description,
      timestamp: Number(timestamp),
    });
    const valid = await verifySignature(walletAddress, signature, message);
    if (!valid) return NextResponse.json({ error: ErrorCode.INVALID_SIGNATURE }, { status: 401 });

    const address = String(walletAddress).toLowerCase();
    const operationKey = `${address}:${WITHDRAW_OPERATION}`;
    if (operationControl.has(operationKey)) {
      return NextResponse.json({ error: ErrorCode.DUPLICATED_OPERATION }, { status: 400 });
    }
    operationControl.set(operationKey, true, MAX_TIMESTAMP_GAP_MS);
    if (await isInBlacklist(address)) return NextResponse.json({ error: ErrorCode.OPERATION_FAILED }, { status: 400 });

    const toAddress = String(description || address).toLowerCase();
    if (!isEvmAddress(toAddress)) {
      return NextResponse.json({ error: ErrorCode.INVALID_TRANSACTION }, { status: 400 });
    }

    const tx = await requestWithdrawal({
      address,
      amount: numericAmount,
      tokenType,
      toAddress,
    });
    return NextResponse.json({ success: true, data: tx });
  } catch (error) {
    return apiError(error, 400);
  }
}
