import Decimal from 'decimal.js';
import { TokenType, TxFlowStatus, TxFlowType } from '@prisma/client';
import prisma from '@/lib/prisma';
import {
  KTB_DECIMALS,
  OTC_SWAP_MAX_USDT,
  OTC_SWAP_MIN_USDT,
  OTC_SWAP_TRANSACTION_PREFIX,
  POLYGON_USDT_DECIMALS,
  SWAP_ORDER_PENDING,
} from '@/constants';
import { isConfiguredAddress, readPairReserves, verifyErc20Transfer } from '@/lib/chain';
import { getCollectionWalletAddress, getRealUsdtAddress, getWithdrawWalletAddress } from '@/lib/config';
import { getUserByAddress, isEvmAddress } from '@/lib/user';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/otc-swap.ts is server-only');
}

export function isOtcSwapTransactionDescription(description?: string | null) {
  return Boolean(description?.startsWith(OTC_SWAP_TRANSACTION_PREFIX));
}

export function parseOtcUsdtAmount(value: unknown) {
  const raw = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,6})?$/.test(raw)) throw new Error('INVALID_AMOUNT');
  const amount = new Decimal(raw);
  if (!amount.isFinite() || amount.lt(OTC_SWAP_MIN_USDT) || amount.gt(OTC_SWAP_MAX_USDT)) {
    throw new Error('INVALID_AMOUNT');
  }
  return amount.toDecimalPlaces(POLYGON_USDT_DECIMALS, Decimal.ROUND_DOWN);
}

/**
 * KTB-per-USDT implied by the pair reserves. OTC fills do not move the pool,
 * so unlike an AMM swap there is no price-impact or slippage component.
 */
export function poolKtbPerUsdt(reserves: { ktbReserve: Decimal; usdtReserve: Decimal }) {
  if (reserves.usdtReserve.lte(0) || reserves.ktbReserve.lte(0)) return new Decimal(0);
  return reserves.ktbReserve.div(reserves.usdtReserve).toDecimalPlaces(18, Decimal.ROUND_DOWN);
}

export function quoteOtcKtbAmount(usdtAmount: Decimal, ktbPerUsdt: Decimal) {
  return usdtAmount.mul(ktbPerUsdt).toDecimalPlaces(KTB_DECIMALS, Decimal.ROUND_DOWN);
}

export function swapOrderTurboQuota(orders: Array<{ ktb_amount: Decimal | string | number; turbo_claimed: Decimal | string | number }>) {
  return orders.reduce(
    (sum, order) => sum.plus(new Decimal(order.ktb_amount.toString()).minus(order.turbo_claimed.toString())),
    new Decimal(0),
  );
}

export async function createOtcSwapOrder(params: {
  address: string;
  txHash: string;
  amount: unknown;
}) {
  const address = params.address.toLowerCase();
  if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
  const paymentTxHash = params.txHash.toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(paymentTxHash)) throw new Error('INVALID_TRANSACTION');
  const usdtAmount = parseOtcUsdtAmount(params.amount);

  const user = await getUserByAddress(address);
  if (!user) throw new Error('USER_NOT_FOUND');

  const existing = await prisma.swap_order.findUnique({ where: { payment_tx_hash: paymentTxHash } });
  if (existing) throw new Error('TRANSACTION_ALREADY_USED');

  const [collectionWallet, withdrawWallet, realUsdtAddress] = await Promise.all([
    getCollectionWalletAddress(),
    getWithdrawWalletAddress(),
    getRealUsdtAddress(),
  ]);
  if (!isConfiguredAddress(collectionWallet)) throw new Error('SWAP_CONFIG_NOT_READY');

  // OTC income is always the real Polygon USDT token, independent of the
  // FakeUSDT token configured for the legacy pool/node payment paths.
  await verifyErc20Transfer({
    txHash: paymentTxHash,
    tokenAddress: realUsdtAddress,
    expectedFrom: address,
    expectedTo: collectionWallet,
    expectedAmount: usdtAmount,
    decimals: POLYGON_USDT_DECIMALS,
  });

  const reserves = await readPairReserves();
  if (!reserves) throw new Error('POOL_PRICE_NOT_READY');
  const poolPrice = poolKtbPerUsdt(reserves);
  if (poolPrice.lte(0)) throw new Error('POOL_PRICE_NOT_READY');
  const ktbAmount = quoteOtcKtbAmount(usdtAmount, poolPrice);
  if (ktbAmount.lte(0)) throw new Error('INVALID_AMOUNT');

  const deliveryFrom = isConfiguredAddress(withdrawWallet) ? withdrawWallet : collectionWallet;
  try {
    return await prisma.$transaction(async (tx) => {
      const delivery = await tx.transaction.create({
        data: {
          tx_hash: '',
          from_address: deliveryFrom,
          to_address: address,
          amount: ktbAmount,
          token_type: TokenType.KTB,
          type: TxFlowType.OUT,
          status: TxFlowStatus.PENDING,
          description: `${OTC_SWAP_TRANSACTION_PREFIX}${paymentTxHash}`,
        },
      });

      const order = await tx.swap_order.create({
        data: {
          user_address: address,
          payment_tx_hash: paymentTxHash,
          usdt_amount: usdtAmount,
          pool_price: poolPrice,
          ktb_amount: ktbAmount,
          transaction_id: delivery.id,
          status: SWAP_ORDER_PENDING,
        },
      });

      return { ...order, transaction: delivery };
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') throw new Error('TRANSACTION_ALREADY_USED');
    throw error;
  }
}
