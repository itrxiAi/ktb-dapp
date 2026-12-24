import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { RewardType, TokenType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { NODE_CLAIM } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';
import { getUserByAddress, isEvmAddress } from '@/lib/user';
import { creditOffchainBalance } from '@/lib/offchain-balance';

// 节点释放手动领取：把指定阶段（或全部阶段）未领取的释放流水一次性翻转并入账。
// 入账资产为 KTB 链下余额，与原先自动入账的资产一致。
export async function POST(req: NextRequest) {
  try {
    const { address, phase, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    if (!isEvmAddress(walletAddress)) throw new Error('INVALID_ADDRESS');

    const numericTimestamp = Number(timestamp);
    assertTimestampFresh(numericTimestamp);

    const numericPhase = phase == null ? null : Number(phase);
    if (numericPhase != null && (!Number.isInteger(numericPhase) || numericPhase < 1)) throw new Error('INVALID_PHASE');

    const signatureText = String(signature || '').toLowerCase();
    const message = await generateOperationHash({
      operationType: NODE_CLAIM,
      amount: 0,
      tokenType: 'KTB',
      walletAddress,
      description: numericPhase == null ? 'all' : `phase${numericPhase}`,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, signatureText, message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const user = await getUserByAddress(walletAddress);
    if (!user) throw new Error('USER_NOT_FOUND');

    const dedupeKey = `NODE_CLAIM:${signatureText}`;
    const existing = await prisma.reward_flow.findUnique({ where: { dedupe_key: dedupeKey } });
    if (existing) throw new Error('DUPLICATED_OPERATION');

    const result = await prisma.$transaction(async (tx) => {
      const subscriptions = await tx.node_subscription.findMany({
        where: {
          user_address: walletAddress,
          ...(numericPhase == null ? {} : { phase: numericPhase }),
        },
        orderBy: { id: 'asc' },
      });
      if (!subscriptions.length) throw new Error('NO_CLAIMABLE_REWARD');

      const subscriptionIds = subscriptions.map((item) => item.id);
      const logs = await tx.node_release_log.findMany({
        where: { subscription_id: { in: subscriptionIds }, claimed: false },
        orderBy: { id: 'asc' },
      });
      const totalToken = logs.reduce((sum, log) => sum.plus(log.release_token.toString()), new Decimal(0));
      if (totalToken.lte(0)) throw new Error('NO_CLAIMABLE_REWARD');

      const totalUsdt = logs.reduce((sum, log) => sum.plus(log.release_usdt.toString()), new Decimal(0));
      await tx.node_release_log.updateMany({
        where: { id: { in: logs.map((log) => log.id) }, claimed: false },
        data: { claimed: true },
      });

      // claimed_token 仅作"用户累计到手代币"的台账，按订单各自归集
      for (const subscription of subscriptions) {
        const subTotal = logs
          .filter((log) => log.subscription_id === subscription.id)
          .reduce((sum, log) => sum.plus(log.release_token.toString()), new Decimal(0));
        if (subTotal.gt(0)) {
          await tx.node_subscription.update({
            where: { id: subscription.id },
            data: { claimed_token: { increment: subTotal } },
          });
        }
      }

      await tx.reward_flow.create({
        data: {
          user_address: walletAddress,
          from_address: walletAddress,
          source_type: RewardType.NODE_RELEASE,
          amount: totalToken,
          amount_usdt: totalUsdt,
          asset: TokenType.KTB,
          tx_hash: null,
          dedupe_key: dedupeKey,
          status: TxFlowStatus.CONFIRMED,
        },
      });
      await creditOffchainBalance({ address: walletAddress, tokenType: TokenType.KTB, amount: totalToken, tx });

      return { claimedToken: totalToken, claimedUsdt: totalUsdt, days: logs.length };
    }).catch((error) => {
      if ((error as { code?: string }).code === 'P2002') throw new Error('DUPLICATED_OPERATION');
      throw error;
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return apiError(error, 400);
  }
}
