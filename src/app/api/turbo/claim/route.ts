import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { RewardType, StakeStatus, TokenType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError, normalizeAddressParam } from '@/lib/api';
import { TURBO_CLAIM } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';
import { getUserByAddress, isEvmAddress } from '@/lib/user';
import { creditOffchainBalance } from '@/lib/offchain-balance';
import { settleUserOrders } from '@/lib/stake';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { swapOrderTurboQuota } from '@/lib/otc-swap';

async function getTurboQuota(address: string) {
  const aggregate = await prisma.swap_order.aggregate({
    where: { user_address: address, direction: 'buy' },
    _sum: { ktb_amount: true, turbo_claimed: true },
  });
  const totalBought = new Decimal(aggregate._sum.ktb_amount?.toString() || 0);
  const totalTurboClaimed = new Decimal(aggregate._sum.turbo_claimed?.toString() || 0);
  return {
    totalBought,
    totalTurboClaimed,
    availableQuota: Decimal.max(totalBought.minus(totalTurboClaimed), new Decimal(0)),
  };
}

export async function GET(req: NextRequest) {
  try {
    const address = normalizeAddressParam(req.nextUrl.searchParams.get('address'));
    if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
    return NextResponse.json({ data: await getTurboQuota(address) });
  } catch (error) {
    return apiError(error, 400);
  }
}

// Contract-less turbo: backend OTC swap orders are the buy-side entitlement.
// Each order's turbo_claimed is consumed FIFO, so every purchased KTB can only
// unlock stake rewards once. No chain swap transaction or txHash is involved.
export async function POST(req: NextRequest) {
  try {
    const { address, maxAmount, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    if (!isEvmAddress(walletAddress)) throw new Error('INVALID_ADDRESS');

    const numericMaxAmount = Number(maxAmount);
    const numericTimestamp = Number(timestamp);
    if (!Number.isFinite(numericMaxAmount) || numericMaxAmount <= 0) throw new Error('INVALID_AMOUNT');
    const maxAmountDecimal = new Decimal(String(maxAmount));
    if (!maxAmountDecimal.isFinite() || maxAmountDecimal.lte(0)) throw new Error('INVALID_AMOUNT');
    assertTimestampFresh(numericTimestamp);

    const signatureText = String(signature || '').toLowerCase();
    const message = await generateOperationHash({
      operationType: TURBO_CLAIM,
      amount: numericMaxAmount,
      tokenType: 'KTB',
      walletAddress,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, signatureText, message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const user = await getUserByAddress(walletAddress);
    if (!user) throw new Error('USER_NOT_FOUND');

    const dedupeKey = `TURBO_CLAIM:${signatureText}`;
    const existing = await prisma.reward_flow.findUnique({ where: { dedupe_key: dedupeKey } });
    if (existing) throw new Error('DUPLICATED_OPERATION');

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
      const swapOrders = await tx.swap_order.findMany({
        where: { user_address: walletAddress, direction: 'buy' },
        orderBy: { id: 'asc' },
      });
      const totalUnclaimed = orders.reduce(
        (sum, order) => sum.plus(new Decimal(order.total_reward.toString()).minus(order.claimed_reward.toString())),
        new Decimal(0)
      );
      const availableQuota = swapOrderTurboQuota(swapOrders);
      const actualClaim = Decimal.min(maxAmountDecimal, availableQuota, totalUnclaimed);
      if (actualClaim.lte(0)) throw new Error('NO_CLAIMABLE_REWARD');

      let remainingReward = actualClaim;
      const claimedByOrder = new Map<number, Decimal>();
      for (const order of orders) {
        if (remainingReward.lte(0)) break;
        const unclaimed = new Decimal(order.total_reward.toString()).minus(order.claimed_reward.toString());
        const take = Decimal.min(unclaimed, remainingReward);
        if (take.lte(0)) continue;
        const updated = await tx.stake_order.updateMany({
          where: { id: order.id, claimed_reward: order.claimed_reward },
          data: { claimed_reward: { increment: take } },
        });
        if (!updated.count) throw new Error('CLAIM_CONFLICT');
        claimedByOrder.set(order.id, take);
        remainingReward = remainingReward.minus(take);
      }

      // Consume OTC purchase quota in order age FIFO. The optimistic-current-value
      // predicate makes a concurrent claim fail and roll back instead of double-consuming.
      let remainingQuota = actualClaim;
      const consumedBySwapOrder = new Map<number, Decimal>();
      for (const order of swapOrders) {
        if (remainingQuota.lte(0)) break;
        const orderAvailable = new Decimal(order.ktb_amount.toString()).minus(order.turbo_claimed.toString());
        const take = Decimal.min(orderAvailable, remainingQuota);
        if (take.lte(0)) continue;
        const updated = await tx.swap_order.updateMany({
          where: { id: order.id, turbo_claimed: order.turbo_claimed },
          data: { turbo_claimed: { increment: take } },
        });
        if (!updated.count) throw new Error('CLAIM_CONFLICT');
        consumedBySwapOrder.set(order.id, take);
        remainingQuota = remainingQuota.minus(take);
      }
      if (remainingQuota.gt(0) || remainingReward.gt(0)) throw new Error('CLAIM_CONFLICT');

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
          tx_hash: null,
          dedupe_key: dedupeKey,
          status: TxFlowStatus.CONFIRMED,
        },
      });
      await creditOffchainBalance({ address: walletAddress, tokenType: TokenType.KTB, amount: actualClaim, tx });

      const totalBought = swapOrders.reduce((sum, order) => sum.plus(order.ktb_amount.toString()), new Decimal(0));
      const totalTurboClaimedBefore = swapOrders.reduce((sum, order) => sum.plus(order.turbo_claimed.toString()), new Decimal(0));
      return {
        actualClaim,
        availableQuota,
        totalBought,
        totalTurboClaimed: totalTurboClaimedBefore.plus(actualClaim),
        consumedOrders: consumedBySwapOrder.size,
      };
    }).catch((error) => {
      if ((error as { code?: string }).code === 'P2002') throw new Error('DUPLICATED_OPERATION');
      throw error;
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return apiError(error, 400);
  }
}
