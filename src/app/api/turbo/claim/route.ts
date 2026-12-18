import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { RewardType, StakeStatus, TokenType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { TURBO_CLAIM } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';
import { getUserByAddress, isEvmAddress } from '@/lib/user';
import { verifyQuickSwapKtbBuy } from '@/lib/chain';
import { creditOffchainBalance } from '@/lib/offchain-balance';
import { settleUserOrders } from '@/lib/stake';
import { getTokenPrice } from '@/lib/tokenPriceCandle';

// Contract-less turbo: the user buys KTB with USDT directly on QuickSwap and submits
// the txHash. The actual bought amount (capped by maxAmount and by the user's unclaimed
// stake rewards) is released from the accrued rewards into off-chain KTB token_points.
export async function POST(req: NextRequest) {
  try {
    const { address, txHash, maxAmount, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    if (!isEvmAddress(walletAddress)) throw new Error('INVALID_ADDRESS');

    const numericMaxAmount = Number(maxAmount);
    const numericTimestamp = Number(timestamp);
    if (!Number.isFinite(numericMaxAmount) || numericMaxAmount <= 0) throw new Error('INVALID_AMOUNT');
    const maxAmountDecimal = new Decimal(String(maxAmount));
    if (!maxAmountDecimal.isFinite() || maxAmountDecimal.lte(0)) throw new Error('INVALID_AMOUNT');
    assertTimestampFresh(numericTimestamp);

    const normalizedTxHash = String(txHash || '').toLowerCase();
    if (!/^0x[a-f0-9]{64}$/.test(normalizedTxHash)) throw new Error('INVALID_TRANSACTION');

    const message = await generateOperationHash({
      operationType: TURBO_CLAIM,
      amount: numericMaxAmount,
      tokenType: 'KTB',
      walletAddress,
      description: normalizedTxHash,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, String(signature || ''), message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const user = await getUserByAddress(walletAddress);
    if (!user) throw new Error('USER_NOT_FOUND');

    const dedupeKey = `TURBO_CLAIM:${normalizedTxHash}`;
    const existing = await prisma.reward_flow.findUnique({ where: { dedupe_key: dedupeKey } });
    if (existing) throw new Error('TRANSACTION_ALREADY_USED');

    const swap = await verifyQuickSwapKtbBuy({ txHash: normalizedTxHash, userAddress: walletAddress });

    let price = new Decimal(0);
    try {
      price = await getTokenPrice();
    } catch {
      price = new Decimal(0);
    }

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      // Settle every active order first so unclaimed totals are current before deduction.
      await settleUserOrders(walletAddress, now, tx);

      const orders = await tx.stake_order.findMany({
        where: { user_address: walletAddress, status: StakeStatus.ACTIVE },
        orderBy: { id: 'asc' },
      });
      const totalUnclaimed = orders.reduce(
        (sum, order) => sum.plus(new Decimal(order.total_reward.toString()).minus(order.claimed_reward.toString())),
        new Decimal(0)
      );
      const actualClaim = Decimal.min(maxAmountDecimal, swap.ktbBought, totalUnclaimed);
      if (actualClaim.lte(0)) throw new Error('NO_CLAIMABLE_REWARD');

      let remaining = actualClaim;
      const claimedByOrder = new Map<number, Decimal>();
      for (const order of orders) {
        if (remaining.lte(0)) break;
        const unclaimed = new Decimal(order.total_reward.toString()).minus(order.claimed_reward.toString());
        const take = Decimal.min(unclaimed, remaining);
        if (take.lte(0)) continue;
        const updated = await tx.stake_order.updateMany({
          where: { id: order.id, claimed_reward: order.claimed_reward },
          data: { claimed_reward: { increment: take } },
        });
        if (!updated.count) throw new Error('CLAIM_CONFLICT');
        claimedByOrder.set(order.id, take);
        remaining = remaining.minus(take);
      }

      for (const order of orders) {
        const increment = claimedByOrder.get(order.id) || new Decimal(0);
        const finalUnclaimed = new Decimal(order.total_reward.toString())
          .minus(order.claimed_reward.toString())
          .minus(increment);
        if (new Decimal(order.amount.toString()).lte(0) && finalUnclaimed.lte(0)) {
          await tx.stake_order.updateMany({
            where: { id: order.id, status: StakeStatus.ACTIVE },
            data: { status: StakeStatus.CLOSED, accrual_finalized: true },
          });
        }
      }

      await tx.reward_flow.create({
        data: {
          user_address: walletAddress,
          from_address: walletAddress,
          source_type: RewardType.STAKE_REWARD,
          amount: actualClaim,
          amount_usdt: actualClaim.mul(price),
          asset: TokenType.KTB,
          tx_hash: normalizedTxHash,
          dedupe_key: dedupeKey,
          status: TxFlowStatus.CONFIRMED,
        },
      });
      await creditOffchainBalance({ address: walletAddress, tokenType: TokenType.KTB, amount: actualClaim, tx });

      return {
        actualClaim,
        ktbBought: swap.ktbBought,
        usdtSpent: swap.usdtSpent,
      };
    }).catch((error) => {
      if ((error as { code?: string }).code === 'P2002') throw new Error('TRANSACTION_ALREADY_USED');
      throw error;
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return apiError(error, 400);
  }
}
