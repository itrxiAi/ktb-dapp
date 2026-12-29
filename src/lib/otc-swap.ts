import Decimal from 'decimal.js';
import { RewardType, TokenType, TxFlowStatus, TxFlowType } from '@prisma/client';
import prisma from '@/lib/prisma';
import {
  KTB_DECIMALS,
  OTC_SELL_FEE_BPS_DEFAULT,
  OTC_SWAP_MAX_USDT,
  OTC_SWAP_MIN_USDT,
  OTC_SWAP_TRANSACTION_PREFIX,
  POLYGON_USDT_DECIMALS,
  SWAP_ORDER_PENDING,
} from '@/constants';
import { isConfiguredAddress, readPairReserves, verifyErc20Transfer } from '@/lib/chain';
import { getCollectionWalletAddress, getKtbTokenAddress, getNumberConfig, getRealUsdtAddress, getWithdrawWalletAddress, setConfigValue, getConfigValue } from '@/lib/config';
import { getUserByAddress, isEvmAddress } from '@/lib/user';
import { creditOffchainBalance } from '@/lib/offchain-balance';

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

// ---------------------------------------------------------------------------
// OTC sell: user pays KTB to the collection wallet, backend pays real USDT.
// The 6% sell fee is retained by the desk in real-USDT form at the moment of
// pricing — no on-chain tax conversion is needed anymore. The fee is split
// 1.5/1.5/3 (ecosystem/designated/genesis dividend) as pure backend accounting.
// ---------------------------------------------------------------------------

export function parseOtcKtbAmount(value: unknown) {
  const raw = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,18})?$/.test(raw)) throw new Error('INVALID_AMOUNT');
  const amount = new Decimal(raw);
  if (!amount.isFinite() || amount.lte(0)) throw new Error('INVALID_AMOUNT');
  return amount.toDecimalPlaces(KTB_DECIMALS, Decimal.ROUND_DOWN);
}

/** USDT-per-KTB implied by the pair reserves (inverse of the buy-side quote). */
export function poolUsdtPerKtb(reserves: { ktbReserve: Decimal; usdtReserve: Decimal }) {
  if (reserves.usdtReserve.lte(0) || reserves.ktbReserve.lte(0)) return new Decimal(0);
  return reserves.usdtReserve.div(reserves.ktbReserve).toDecimalPlaces(18, Decimal.ROUND_DOWN);
}

/**
 * Split the sell fee as backend accounting. Genesis share (3% of gross) is
 * credited pro-rata to qualified genesis nodes' off-chain USDT balance;
 * ecosystem/designated shares accrue into config counters for ops settlement.
 * Must run inside the same transaction as the order creation.
 */
async function distributeSellFee(params: {
  tx: PrismaTx;
  paymentTxHash: string;
  collectionWallet: string;
  grossUsdt: Decimal;
}) {
  const { tx, paymentTxHash, collectionWallet, grossUsdt } = params;
  const [ecosystemBps, designatedBps, genesisBps] = await Promise.all([
    getNumberConfig('OTC_SELL_DIST_ECOSYSTEM_BPS', 150),
    getNumberConfig('OTC_SELL_DIST_DESIGNATED_BPS', 150),
    getNumberConfig('OTC_SELL_DIST_GENESIS_BPS', 300),
  ]);
  const share = (bps: number) => grossUsdt.mul(bps).div(10_000).toDecimalPlaces(6, Decimal.ROUND_DOWN);

  const ecosystemAmount = share(ecosystemBps);
  const designatedAmount = share(designatedBps);
  const genesisAmount = share(genesisBps);

  if (ecosystemAmount.gt(0)) {
    const current = new Decimal((await getConfigValue('sell_tax_accrued_ecosystem')) || '0');
    await setConfigValue('sell_tax_accrued_ecosystem', current.plus(ecosystemAmount).toFixed());
  }
  if (designatedAmount.gt(0)) {
    const current = new Decimal((await getConfigValue('sell_tax_accrued_designated')) || '0');
    await setConfigValue('sell_tax_accrued_designated', current.plus(designatedAmount).toFixed());
  }

  if (!genesisAmount.gt(0)) return { creditedNodes: 0 };

  const nodes = await tx.genesis_node.findMany({ where: { qualified: true }, orderBy: { rank: 'asc' } });
  const totalShares = nodes.reduce((sum, node) => sum + node.shares, 0);
  if (!nodes.length || totalShares <= 0) return { creditedNodes: 0 };

  const perShare = genesisAmount.div(totalShares);
  let creditedNodes = 0;
  for (const node of nodes) {
    const amount = perShare.times(node.shares);
    if (amount.lte(0)) continue;
    await tx.reward_flow.create({
      data: {
        user_address: node.user_address,
        from_address: collectionWallet,
        source_type: RewardType.NODE_DIVIDEND,
        amount,
        amount_usdt: amount,
        asset: TokenType.USDT,
        tx_hash: paymentTxHash,
        dedupe_key: `NODE_DIVIDEND:OTC_SELL:${paymentTxHash}:${node.user_address}`,
        status: TxFlowStatus.CONFIRMED,
      },
    });
    await tx.genesis_node.update({
      where: { user_address: node.user_address },
      data: { dividend_total: { increment: amount } },
    });
    await creditOffchainBalance({
      address: node.user_address,
      tokenType: TokenType.USDT,
      amount,
      tx,
    });
    creditedNodes++;
  }
  return { creditedNodes };
}

type PrismaTx = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function createOtcSellOrder(params: {
  address: string;
  txHash: string;
  amount: unknown;
}) {
  const address = params.address.toLowerCase();
  if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
  const paymentTxHash = params.txHash.toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(paymentTxHash)) throw new Error('INVALID_TRANSACTION');
  const ktbAmount = parseOtcKtbAmount(params.amount);

  const user = await getUserByAddress(address);
  if (!user) throw new Error('USER_NOT_FOUND');

  const existing = await prisma.swap_order.findUnique({ where: { payment_tx_hash: paymentTxHash } });
  if (existing) throw new Error('TRANSACTION_ALREADY_USED');

  const [collectionWallet, withdrawWallet, ktbAddress] = await Promise.all([
    getCollectionWalletAddress(),
    getWithdrawWalletAddress(),
    getKtbTokenAddress(),
  ]);
  if (!isConfiguredAddress(collectionWallet)) throw new Error('SWAP_CONFIG_NOT_READY');

  // KTB enters the collection wallet as a plain P2P transfer (untaxed on-chain);
  // the 6% sell fee is a pure pricing deduction inside this order.
  await verifyErc20Transfer({
    txHash: paymentTxHash,
    tokenAddress: ktbAddress,
    expectedFrom: address,
    expectedTo: collectionWallet,
    expectedAmount: ktbAmount,
    decimals: KTB_DECIMALS,
  });

  const reserves = await readPairReserves();
  if (!reserves) throw new Error('POOL_PRICE_NOT_READY');
  const ktbPerUsdt = poolKtbPerUsdt(reserves);
  if (ktbPerUsdt.lte(0)) throw new Error('POOL_PRICE_NOT_READY');

  const usdtPerKtb = poolUsdtPerKtb(reserves);
  const grossUsdt = ktbAmount.mul(usdtPerKtb).toDecimalPlaces(6, Decimal.ROUND_DOWN);
  if (grossUsdt.lt(OTC_SWAP_MIN_USDT) || grossUsdt.gt(OTC_SWAP_MAX_USDT)) throw new Error('INVALID_AMOUNT');

  const feeBps = await getNumberConfig('OTC_SELL_FEE_BPS', OTC_SELL_FEE_BPS_DEFAULT);
  const feeUsdt = grossUsdt.mul(feeBps).div(10_000).toDecimalPlaces(6, Decimal.ROUND_DOWN);
  const netUsdt = grossUsdt.minus(feeUsdt);
  if (netUsdt.lte(0)) throw new Error('INVALID_AMOUNT');

  const deliveryFrom = isConfiguredAddress(withdrawWallet) ? withdrawWallet : collectionWallet;
  try {
    return await prisma.$transaction(async (tx) => {
      const delivery = await tx.transaction.create({
        data: {
          tx_hash: '',
          from_address: deliveryFrom,
          to_address: address,
          amount: netUsdt,
          token_type: TokenType.REAL_USDT,
          type: TxFlowType.OUT,
          status: TxFlowStatus.PENDING,
          description: `${OTC_SWAP_TRANSACTION_PREFIX}${paymentTxHash}`,
        },
      });

      const order = await tx.swap_order.create({
        data: {
          user_address: address,
          payment_tx_hash: paymentTxHash,
          usdt_amount: netUsdt,
          pool_price: ktbPerUsdt,
          ktb_amount: ktbAmount,
          direction: 'sell',
          fee_bps: feeBps,
          fee_usdt: feeUsdt,
          transaction_id: delivery.id,
          status: SWAP_ORDER_PENDING,
        },
      });

      await distributeSellFee({
        tx,
        paymentTxHash,
        collectionWallet,
        grossUsdt,
      });

      return { ...order, transaction: delivery };
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') throw new Error('TRANSACTION_ALREADY_USED');
    throw error;
  }
}
