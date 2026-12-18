import Decimal from 'decimal.js';
import { createWalletClient, formatUnits, http, parseUnits, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { polygon } from 'viem/chains';
import { RewardType, TokenType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { erc20Abi, ktbTokenAbi, quickSwapRouterAbi, stakingAbi } from '@/lib/abis';
import { getPolygonRpcUrl, isConfiguredAddress, polygonPublicClient, readErc20Balance, waitForTransaction } from '@/lib/chain';
import {
  getCollectionWalletAddress,
  getDesignatedWalletAddress,
  getEcosystemWalletAddress,
  getKtbTokenAddress,
  getKtbUsdtPairAddress,
  getNumberConfig,
  getQuickSwapRouterAddress,
  getStakingContractAddress,
  getTaxConversionThresholdUsdt,
  getUsdtTokenAddress,
  getWithdrawWalletAddress,
} from '@/lib/config';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { creditOffchainBalance } from '@/lib/offchain-balance';
import { KTB_DECIMALS, POLYGON_USDT_DECIMALS, ZERO_ADDRESS } from '@/constants';

function keeperWalletClient(privateKey: string) {
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  return {
    account,
    client: createWalletClient({ account, chain: polygon, transport: http(getPolygonRpcUrl()) }),
  };
}

function addressFromPrivateKey(privateKey?: string) {
  if (!privateKey) return null;
  try {
    return privateKeyToAccount(privateKey as `0x${string}`).address.toLowerCase();
  } catch {
    return null;
  }
}

function getTaxConversionPrivateKey() {
  return process.env.TAX_KEEPER_PRIVATE_KEY || process.env.KEEPER_PRIVATE_KEY || '';
}

async function readStakingRewardPool(stakingAddress: string) {
  if (!isConfiguredAddress(stakingAddress)) return null;
  try {
    const value = await polygonPublicClient.readContract({
      address: stakingAddress as Address,
      abi: stakingAbi,
      functionName: 'rewardPool',
    });
    return new Decimal(formatUnits(value, KTB_DECIMALS));
  } catch {
    return null;
  }
}

export async function getKeeperStatus() {
  const [collectionWallet, ktbToken, usdtToken, withdrawWallet, stakingContract] = await Promise.all([
    getCollectionWalletAddress(),
    getKtbTokenAddress(),
    getUsdtTokenAddress(),
    getWithdrawWalletAddress(),
    getStakingContractAddress(),
  ]);
  const keeperWallet = addressFromPrivateKey(process.env.KEEPER_PRIVATE_KEY);
  const taxKeeperWallet = addressFromPrivateKey(getTaxConversionPrivateKey());

  const [price, collectionKtb, taxKeeperKtb, withdrawKtb, withdrawUsdt, stakingRewardPool] = await Promise.all([
    getTokenPrice(),
    readErc20Balance(ktbToken, collectionWallet, KTB_DECIMALS).catch(() => new Decimal(0)),
    taxKeeperWallet ? readErc20Balance(ktbToken, taxKeeperWallet, KTB_DECIMALS).catch(() => new Decimal(0)) : Promise.resolve(new Decimal(0)),
    readErc20Balance(ktbToken, withdrawWallet, KTB_DECIMALS).catch(() => new Decimal(0)),
    readErc20Balance(usdtToken, withdrawWallet, POLYGON_USDT_DECIMALS).catch(() => new Decimal(0)),
    readStakingRewardPool(stakingContract),
  ]);

  let contractTaxWallet: string | null = null;
  let contractBurner: string | null = null;
  let collectionIsFeeExempt: boolean | null = null;
  let taxKeeperIsFeeExempt: boolean | null = null;
  if (isConfiguredAddress(ktbToken)) {
    try {
      contractTaxWallet = String(await polygonPublicClient.readContract({
        address: ktbToken as Address,
        abi: ktbTokenAbi,
        functionName: 'taxWallet',
      })).toLowerCase();
    } catch {
      contractTaxWallet = null;
    }
    try {
      contractBurner = String(await polygonPublicClient.readContract({
        address: ktbToken as Address,
        abi: ktbTokenAbi,
        functionName: 'burner',
      })).toLowerCase();
    } catch {
      contractBurner = null;
    }
    if (isConfiguredAddress(collectionWallet)) {
      try {
        collectionIsFeeExempt = Boolean(await polygonPublicClient.readContract({
          address: ktbToken as Address,
          abi: ktbTokenAbi,
          functionName: 'isFeeExempt',
          args: [collectionWallet as Address],
        }));
      } catch {
        collectionIsFeeExempt = null;
      }
    }
    if (taxKeeperWallet) {
      try {
        taxKeeperIsFeeExempt = Boolean(await polygonPublicClient.readContract({
          address: ktbToken as Address,
          abi: ktbTokenAbi,
          functionName: 'isFeeExempt',
          args: [taxKeeperWallet as Address],
        }));
      } catch {
        taxKeeperIsFeeExempt = null;
      }
    }
  }

  const threshold = await getTaxConversionThresholdUsdt();
  const collectionValueUsdt = collectionKtb.mul(price);
  const taxKeeperValueUsdt = taxKeeperKtb.mul(price);
  return {
    collectionWallet,
    withdrawWallet,
    stakingContract,
    keeperWallet,
    taxKeeperWallet,
    taxKeeperMatchesCollection: taxKeeperWallet && isConfiguredAddress(collectionWallet) ? taxKeeperWallet === collectionWallet : null,
    contractTaxWallet,
    taxWalletMatchesCollection: contractTaxWallet && isConfiguredAddress(collectionWallet) ? contractTaxWallet === collectionWallet : null,
    collectionIsFeeExempt,
    taxKeeperIsFeeExempt,
    contractBurner,
    burnerMatchesKeeper: contractBurner && keeperWallet ? contractBurner === keeperWallet : null,
    collectionKtb: collectionKtb.toFixed(),
    collectionValueUsdt: collectionValueUsdt.toFixed(),
    taxKeeperKtb: taxKeeperKtb.toFixed(),
    taxKeeperValueUsdt: taxKeeperValueUsdt.toFixed(),
    taxConversionThresholdUsdt: threshold,
    taxConversionReady: taxKeeperValueUsdt.gte(threshold),
    withdrawWalletKtb: withdrawKtb.toFixed(),
    withdrawWalletUsdt: withdrawUsdt.toFixed(),
    stakingRewardPoolKtb: stakingRewardPool ? stakingRewardPool.toFixed() : null,
    stakingRewardPoolUsdt: stakingRewardPool ? stakingRewardPool.mul(price).toFixed() : null,
  };
}

export async function executePoolDeflation() {
  const privateKey = process.env.KEEPER_PRIVATE_KEY;
  if (!privateKey) return { status: 'skipped', reason: 'KEEPER_PRIVATE_KEY not configured' };
  const [token, pair] = await Promise.all([getKtbTokenAddress(), getKtbUsdtPairAddress()]);
  if (token === ZERO_ADDRESS || pair === ZERO_ADDRESS) return { status: 'skipped', reason: 'KTB token or pair not configured' };
  const { account, client } = keeperWalletClient(privateKey);
  const contractBurner = await polygonPublicClient.readContract({
    address: token as Address,
    abi: ktbTokenAbi,
    functionName: 'burner',
  });
  if (String(contractBurner).toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(`KEEPER_BURNER_MISMATCH: keeper key controls ${account.address.toLowerCase()}, but contract burner is ${String(contractBurner).toLowerCase()}`);
  }
  const hash = await client.writeContract({
    address: token as Address,
    abi: ktbTokenAbi,
    functionName: 'burnFromPair',
    args: [pair as Address],
  });
  return { status: 'submitted', txHash: hash };
}

export async function executeTaxConversion() {
  const privateKey = getTaxConversionPrivateKey();
  if (!privateKey) throw new Error('TAX_KEEPER_PRIVATE_KEY or KEEPER_PRIVATE_KEY not configured');
  const { account, client } = keeperWalletClient(privateKey);
  const [token, usdt, router, ecosystemWallet, designatedWallet, collectionWallet] = await Promise.all([
    getKtbTokenAddress(),
    getUsdtTokenAddress(),
    getQuickSwapRouterAddress(),
    getEcosystemWalletAddress(),
    getDesignatedWalletAddress(),
    getCollectionWalletAddress(),
  ]);
  if (!isConfiguredAddress(token) || !isConfiguredAddress(usdt) || !isConfiguredAddress(router) || !isConfiguredAddress(collectionWallet)) {
    throw new Error('keeper token, router or collection wallet addresses are not configured');
  }
  if (!isConfiguredAddress(ecosystemWallet) || !isConfiguredAddress(designatedWallet)) {
    throw new Error('ecosystem or designated wallet addresses are not configured');
  }
  const taxKeeperWallet = account.address.toLowerCase();
  if (taxKeeperWallet === collectionWallet) {
    throw new Error('COLLECTION_PRIVATE_KEY_NOT_ALLOWED_ON_SERVER: tax keeper must be a separate hot wallet; transfer tax KTB from collection offline first');
  }

  const [contractTaxWallet, collectionIsFeeExempt, taxKeeperIsFeeExempt] = await Promise.all([
    polygonPublicClient.readContract({
      address: token as Address,
      abi: ktbTokenAbi,
      functionName: 'taxWallet',
    }),
    polygonPublicClient.readContract({
      address: token as Address,
      abi: ktbTokenAbi,
      functionName: 'isFeeExempt',
      args: [collectionWallet as Address],
    }),
    polygonPublicClient.readContract({
      address: token as Address,
      abi: ktbTokenAbi,
      functionName: 'isFeeExempt',
      args: [taxKeeperWallet as Address],
    }),
  ]);
  if (String(contractTaxWallet).toLowerCase() !== collectionWallet) {
    throw new Error(`COLLECTION_TAX_WALLET_MISMATCH: contract taxWallet is ${String(contractTaxWallet).toLowerCase()}, but configured collection wallet is ${collectionWallet}`);
  }
  if (!collectionIsFeeExempt) throw new Error('COLLECTION_WALLET_NOT_FEE_EXEMPT');
  if (!taxKeeperIsFeeExempt) throw new Error('TAX_KEEPER_WALLET_NOT_FEE_EXEMPT');

  const balance = await readErc20Balance(token, taxKeeperWallet, KTB_DECIMALS);
  if (balance.lte(0)) {
    throw new Error(taxKeeperWallet === collectionWallet
      ? 'collection/tax keeper wallet KTB balance is zero'
      : 'tax keeper KTB balance is zero; transfer collected tax tokens from collection wallet first');
  }

  const amountIn = parseUnits(balance.toFixed(), KTB_DECIMALS);
  const path = [token as Address, usdt as Address];
  const amounts = await polygonPublicClient.readContract({
    address: router as Address,
    abi: quickSwapRouterAbi,
    functionName: 'getAmountsOut',
    args: [amountIn, path],
  });
  const expectedOutRaw = amounts[amounts.length - 1];
  if (!expectedOutRaw || expectedOutRaw <= BigInt(0)) throw new Error('QuickSwap quote returned zero output');

  const slippageConfig = await getNumberConfig('TAX_SWAP_SLIPPAGE_BPS', 100);
  if (!Number.isInteger(slippageConfig) || slippageConfig < 0 || slippageConfig > 2000) {
    throw new Error('TAX_SWAP_SLIPPAGE_BPS must be an integer between 0 and 2000');
  }
  const amountOutMin = expectedOutRaw * BigInt(10000 - slippageConfig) / BigInt(10000);
  if (amountOutMin <= BigInt(0)) throw new Error('QuickSwap minimum output is zero');

  const allowance = await polygonPublicClient.readContract({
    address: token as Address,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account.address, router as Address],
  });
  let approveHash: string | null = null;
  if (allowance < amountIn) {
    approveHash = await client.writeContract({
      address: token as Address,
      abi: erc20Abi,
      functionName: 'approve',
      args: [router as Address, amountIn],
    });
    await waitForTransaction(approveHash);
  }

  const beforeUsdt = await readErc20Balance(usdt, account.address, POLYGON_USDT_DECIMALS);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const swapHash = await client.writeContract({
    address: router as Address,
    abi: quickSwapRouterAbi,
    functionName: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
    args: [amountIn, amountOutMin, path, account.address, deadline],
  });
  await waitForTransaction(swapHash);
  const afterUsdt = await readErc20Balance(usdt, account.address, POLYGON_USDT_DECIMALS);
  const received = afterUsdt.minus(beforeUsdt);
  if (received.lte(0)) throw new Error('swap completed but no USDT balance increase detected');

  const ecosystemAmount = received.mul(0.25);
  const designatedAmount = received.mul(0.25);
  const nodePoolAmount = received.minus(ecosystemAmount).minus(designatedAmount);

  for (const [to, amount] of [
    [ecosystemWallet, ecosystemAmount],
    [designatedWallet, designatedAmount],
  ] as const) {
    const hash = await client.writeContract({
      address: usdt as Address,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [to as Address, parseUnits(amount.toFixed(6), POLYGON_USDT_DECIMALS)],
    });
    await waitForTransaction(hash);
  }

  const nodes = await prisma.genesis_node.findMany({ where: { qualified: true }, orderBy: { rank: 'asc' } });
  let creditedNodes = 0;
  if (nodes.length) {
    const share = nodePoolAmount.div(nodes.length);
    for (const node of nodes) {
      await prisma.$transaction(async (tx) => {
        await tx.reward_flow.create({
          data: {
            user_address: node.user_address,
            from_address: account.address.toLowerCase(),
            source_type: RewardType.NODE_DIVIDEND,
            amount: share,
            amount_usdt: share,
            asset: TokenType.USDT,
            tx_hash: swapHash,
            dedupe_key: `NODE_DIVIDEND:${swapHash}:${node.user_address}`,
            status: TxFlowStatus.CONFIRMED,
          },
        });
        await tx.genesis_node.update({
          where: { user_address: node.user_address },
          data: { dividend_total: { increment: share } },
        });
        await creditOffchainBalance({
          address: node.user_address,
          tokenType: TokenType.USDT,
          amount: share,
          tx,
        });
      });
      creditedNodes++;
    }
  }

  return {
    status: 'success',
    approveHash,
    swapHash,
    soldKtb: balance.toFixed(),
    expectedOutUsdt: formatUnits(expectedOutRaw, POLYGON_USDT_DECIMALS),
    amountOutMinUsdt: formatUnits(amountOutMin, POLYGON_USDT_DECIMALS),
    slippageBps: slippageConfig,
    receivedUsdt: received.toFixed(),
    ecosystemAmount: ecosystemAmount.toFixed(),
    designatedAmount: designatedAmount.toFixed(),
    nodePoolAmount: nodePoolAmount.toFixed(),
    creditedNodes,
  };
}

export async function rewardFundingWatch() {
  const status = await getKeeperStatus();
  const [minKtb, minUsdt, minRewardPoolKtb, minRewardPoolUsdt] = await Promise.all([
    getNumberConfig('REWARD_FUNDING_MIN_KTB', 0),
    getNumberConfig('REWARD_FUNDING_MIN_USDT', 0),
    getNumberConfig('REWARD_POOL_MIN_KTB', 0),
    getNumberConfig('REWARD_POOL_MIN_USDT', 0),
  ]);
  const warnings: string[] = [];
  if (minKtb > 0 && new Decimal(status.withdrawWalletKtb).lt(minKtb)) warnings.push('withdraw wallet KTB balance below threshold');
  if (minUsdt > 0 && new Decimal(status.withdrawWalletUsdt).lt(minUsdt)) warnings.push('withdraw wallet USDT balance below threshold');

  if (isConfiguredAddress(status.stakingContract)) {
    if (status.stakingRewardPoolKtb === null) {
      warnings.push('staking rewardPool is unavailable');
    } else {
      if (minRewardPoolKtb > 0 && new Decimal(status.stakingRewardPoolKtb).lt(minRewardPoolKtb)) warnings.push('staking rewardPool KTB balance below threshold');
      if (minRewardPoolUsdt > 0 && status.stakingRewardPoolUsdt !== null && new Decimal(status.stakingRewardPoolUsdt).lt(minRewardPoolUsdt)) warnings.push('staking rewardPool USDT value below threshold');
    }
  }

  if (status.taxKeeperMatchesCollection === true) warnings.push('collection wallet private key appears to be configured on server; use a separate tax keeper hot wallet');
  if (status.taxWalletMatchesCollection === false) warnings.push('configured collection wallet does not match KTB contract taxWallet');
  if (status.collectionIsFeeExempt === false) warnings.push('collection wallet is not fee exempt on KTB contract');
  if (status.taxKeeperIsFeeExempt === false) warnings.push('tax conversion keeper wallet is not fee exempt on KTB contract');
  if (
    status.taxKeeperMatchesCollection === false &&
    new Decimal(status.collectionValueUsdt).gte(status.taxConversionThresholdUsdt) &&
    new Decimal(status.taxKeeperValueUsdt).lt(status.taxConversionThresholdUsdt)
  ) warnings.push('collection wallet has tax tokens waiting for transfer to tax keeper');
  if (status.burnerMatchesKeeper === false) warnings.push('KEEPER_PRIVATE_KEY does not match KTB contract burner');

  for (const warning of warnings) console.warn(`Reward funding warning: ${warning}`, status);
  return { ...status, warnings };
}
