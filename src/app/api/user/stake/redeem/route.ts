import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { StakeStatus, TokenType, TxFlowType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { MAX_TIMESTAMP_GAP_MS, STAKE_REDEEM } from '@/constants';
import { assertTimestampFresh, operationControl, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';
import { isEvmAddress } from '@/lib/user';
import { creditOffchainBalance } from '@/lib/offchain-balance';
import { redeemablePrincipalAt, settleOrderAccrual } from '@/lib/stake';

// Centralized redeem: no on-chain transfer. The released principal is credited to the
// user's off-chain KTB token_points and can later be withdrawn through the normal flow.
export async function POST(req: NextRequest) {
  try {
    const { address, orderId, amount, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    if (!isEvmAddress(walletAddress)) throw new Error('INVALID_ADDRESS');

    const numericOrderId = Number(orderId);
    if (!Number.isInteger(numericOrderId) || numericOrderId <= 0) throw new Error('ORDER_NOT_FOUND');
    const numericAmount = Number(amount);
    const numericTimestamp = Number(timestamp);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) throw new Error('INVALID_AMOUNT');
    const amountDecimal = new Decimal(String(amount));
    if (!amountDecimal.isFinite() || amountDecimal.lte(0)) throw new Error('INVALID_AMOUNT');
    assertTimestampFresh(numericTimestamp);

    const message = await generateOperationHash({
      operationType: STAKE_REDEEM,
      amount: numericAmount,
      tokenType: 'KTB',
      walletAddress,
      description: String(orderId),
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, String(signature || ''), message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const operationKey = `${walletAddress}:${STAKE_REDEEM}:${numericOrderId}`;
    if (operationControl.has(operationKey)) throw new Error('DUPLICATED_OPERATION');
    operationControl.set(operationKey, true, MAX_TIMESTAMP_GAP_MS);

    const order = await prisma.stake_order.findUnique({ where: { id: numericOrderId } });
    if (!order || order.user_address !== walletAddress) throw new Error('ORDER_NOT_FOUND');
    if (order.status !== StakeStatus.ACTIVE) throw new Error('ORDER_NOT_ACTIVE');

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      // Settle accrual first so historical interest compounds on the pre-redeem principal.
      const settled = await settleOrderAccrual(order.id, now, tx);
      const current = settled.order;
      const redeemable = redeemablePrincipalAt(current, now);
      if (amountDecimal.gt(redeemable)) throw new Error('REDEEM_EXCEEDS_REDEEMABLE');

      const remaining = new Decimal(current.amount.toString()).minus(amountDecimal);
      const unclaimed = new Decimal(current.total_reward.toString()).minus(current.claimed_reward.toString());
      const close = remaining.lte(0) && unclaimed.lte(0);

      const updated = await tx.stake_order.updateMany({
        where: {
          id: order.id,
          status: StakeStatus.ACTIVE,
          amount: current.amount,
          redeemed_amount: current.redeemed_amount,
        },
        data: {
          amount: { decrement: amountDecimal },
          redeemed_amount: { increment: amountDecimal },
          ...(close ? { status: StakeStatus.CLOSED, accrual_finalized: true } : {}),
        },
      });
      if (!updated.count) throw new Error('REDEEM_CONFLICT');

      await creditOffchainBalance({ address: walletAddress, tokenType: TokenType.KTB, amount: amountDecimal, tx });
      await tx.tx_flow.create({
        data: {
          user_address: walletAddress,
          amount: amountDecimal,
          type: TxFlowType.IN,
          token_type: TokenType.KTB,
          status: TxFlowStatus.CONFIRMED,
          description: `STAKE_REDEEM:${order.id}`,
        },
      });

      return {
        orderId: order.id,
        redeemed: amountDecimal,
        remainingPrincipal: remaining,
        closed: close,
      };
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return apiError(error, 400);
  }
}
