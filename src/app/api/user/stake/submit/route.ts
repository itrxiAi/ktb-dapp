import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { StakeStatus, StakeType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';
import { KTB_DECIMALS, STAKE_FIXED_TERM_DAYS, STAKE_SUBMIT } from '@/constants';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { generateOperationHash } from '@/utils/operation';
import { getUserByAddress, isEvmAddress } from '@/lib/user';
import { getCollectionWalletAddress, getKtbTokenAddress } from '@/lib/config';
import { isConfiguredAddress, verifyErc20Transfer } from '@/lib/chain';
import { normalizeStakeType } from '@/lib/stake';

// Centralized stake submission: the user transfers KTB directly to the collection
// wallet, then submits the txHash here. No staking contract interaction.
export async function POST(req: NextRequest) {
  try {
    const { address, txHash, stakeType, amount, timestamp, signature } = await req.json();
    const walletAddress = String(address || '').toLowerCase();
    if (!isEvmAddress(walletAddress)) throw new Error('INVALID_ADDRESS');

    const numericAmount = Number(amount);
    const numericTimestamp = Number(timestamp);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) throw new Error('INVALID_AMOUNT');
    const amountDecimal = new Decimal(String(amount));
    if (!amountDecimal.isFinite() || amountDecimal.lte(0)) throw new Error('INVALID_AMOUNT');
    assertTimestampFresh(numericTimestamp);

    const normalizedTxHash = String(txHash || '').toLowerCase();
    if (!/^0x[a-f0-9]{64}$/.test(normalizedTxHash)) throw new Error('INVALID_TRANSACTION');
    const type = normalizeStakeType(stakeType);

    const description = `${normalizedTxHash}|${String(stakeType)}`;
    const message = await generateOperationHash({
      operationType: STAKE_SUBMIT,
      amount: numericAmount,
      tokenType: 'KTB',
      walletAddress,
      description,
      timestamp: numericTimestamp,
    });
    const valid = await verifySignature(walletAddress, String(signature || ''), message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const user = await getUserByAddress(walletAddress);
    if (!user) throw new Error('USER_NOT_FOUND');

    const existing = await prisma.stake_order.findUnique({ where: { chain_order_id: normalizedTxHash } });
    if (existing) throw new Error('TRANSACTION_ALREADY_USED');

    const [collectionWallet, ktbToken] = await Promise.all([getCollectionWalletAddress(), getKtbTokenAddress()]);
    if (!isConfiguredAddress(collectionWallet) || !isConfiguredAddress(ktbToken)) {
      throw new Error('STAKE_CONFIG_NOT_READY');
    }

    await verifyErc20Transfer({
      txHash: normalizedTxHash,
      tokenAddress: ktbToken,
      expectedFrom: walletAddress,
      expectedTo: collectionWallet,
      expectedAmount: amountDecimal,
      decimals: KTB_DECIMALS,
    });

    const startAt = new Date();
    const termDays = type === StakeType.FIXED_180
      ? STAKE_FIXED_TERM_DAYS.FIXED_180
      : type === StakeType.FIXED_360
        ? STAKE_FIXED_TERM_DAYS.FIXED_360
        : 0;

    let order;
    try {
      order = await prisma.stake_order.create({
        data: {
          chain_order_id: normalizedTxHash,
          user_address: walletAddress,
          stake_type: type,
          amount: amountDecimal,
          initial_amount: amountDecimal,
          start_at: startAt,
          end_at: termDays ? new Date(startAt.getTime() + termDays * 86_400_000) : null,
          status: StakeStatus.ACTIVE,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new Error('TRANSACTION_ALREADY_USED');
      throw error;
    }

    return NextResponse.json({ success: true, data: order });
  } catch (error) {
    return apiError(error, 400);
  }
}
