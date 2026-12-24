import { NextResponse } from 'next/server';
import {
  getCollectionWalletAddress,
  getEnvironment,
  getKtbTokenAddress,
  getKtbUsdtPairAddress,
  getQuickSwapRouterAddress,
  getStakingContractAddress,
  getUcardUrl,
  getPairUsdtAddress,
  getRealUsdtAddress,
  getWithdrawFeeRatio,
} from '@/lib/config';
import { KTB_DECIMALS, NODE_PAYMENT_DEFAULT_CONFIRMATIONS, POLYGON_CHAIN_ID, POLYGON_USDT_DECIMALS } from '@/constants';

export async function POST() {
  return await GET();
}

export async function GET() {
  const [tokenAddress, stakingAddress, pairAddress, collectionWallet, usdtAddress, realUsdtAddress, router, ucardUrl] = await Promise.all([
    getKtbTokenAddress(),
    getStakingContractAddress(),
    getKtbUsdtPairAddress(),
    getCollectionWalletAddress(),
    getPairUsdtAddress(),
    getRealUsdtAddress(),
    getQuickSwapRouterAddress(),
    getUcardUrl(),
  ]);
  return NextResponse.json({
    version: 'ktb-dapp',
    environment: getEnvironment(),
    chainId: POLYGON_CHAIN_ID,
    tokenAddress,
    ktbAddress: tokenAddress,
    stakingAddress,
    pairAddress,
    collectionWallet,
    hotWalletAddress: collectionWallet,
    usdtAddress,
    realUsdtAddress,
    quickSwapRouter: router,
    quickSwapRouterAddress: router,
    ucardUrl,
    tokenDecimals: KTB_DECIMALS,
    usdtDecimals: POLYGON_USDT_DECIMALS,
    withdrawTokenFeeRatio: await getWithdrawFeeRatio(),
    minCashOutAmountToken: 0,
    minCashOutAmountUsdt: 0,
    constantFee: 0,
    nodePaymentConfirmations: Number(process.env.NODE_PAYMENT_CONFIRMATIONS || NODE_PAYMENT_DEFAULT_CONFIRMATIONS),
  });
}
