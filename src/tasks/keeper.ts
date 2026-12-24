import Decimal from 'decimal.js';
import { createWalletClient, formatUnits, http, parseEventLogs, parseUnits, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ACTIVE_CHAIN, USDT_DECIMALS } from '@/lib/active-chain';
import { RewardType, TokenType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { erc20Abi, ktbTokenAbi, quickSwapRouterAbi, stakingAbi, taxDistributorAbi } from '@/lib/abis';
import { getPolygonRpcUrl, isConfiguredAddress, chainPublicClient, readErc20Balance, waitForTransaction } from '@/lib/chain';
import {
  getCollectionWalletAddress,
  getTaxDistributorAddress,
  getDesignatedWalletAddress,
  getEcosystemWalletAddress,
  getKtbTokenAddress,
  getKtbUsdtPairAddress,
  getNumberConfig,
  getQuickSwapRouterAddress,
  getStakingContractAddress,
  getTaxConversionThresholdUsdt,
  getPairUsdtAddress,
  getWithdrawWalletAddress,
} from '@/lib/config';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { creditOffchainBalance } from '@/lib/offchain-balance';
import { KTB_DECIMALS, POLYGON_USDT_DECIMALS, ZERO_ADDRESS } from '@/constants';

function keeperWalletClient(privateKey: string) {
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  return {
    account,
    client: createWalletClient({ account, chain: ACTIVE_CHAIN, transport: http(getPolygonRpcUrl()) }),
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
    const value = await chainPublicClient.readContract({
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
    getPairUsdtAddress(),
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
      contractTaxWallet = String(await chainPublicClient.readContract({
        address: ktbToken as Address,
        abi: ktbTokenAbi,
        functionName: 'taxWallet',
      })).toLowerCase();
    } catch {
      contractTaxWallet = null;
    }
    try {
      contractBurner = String(await chainPublicClient.readContract({
        address: ktbToken as Address,
        abi: ktbTokenAbi,
        functionName: 'burner',
      })).toLowerCase();
    } catch {
      contractBurner = null;
    }
    if (isConfiguredAddress(collectionWallet)) {
      try {
        collectionIsFeeExempt = Boolean(await chainPublicClient.readContract({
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
        taxKeeperIsFeeExempt = Boolean(await chainPublicClient.readContract({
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
  const contractBurner = await chainPublicClient.readContract({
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
  // 触发 TaxDistributor 合约执行：合约把归集的税币 KTB 卖成 USDT 并三份分发。
  // 触发私钥只付 gas、不接触资金，资金流向由合约限定。
  const privateKey = getTaxConversionPrivateKey();
  if (!privateKey) throw new Error('TAX_KEEPER_PRIVATE_KEY or KEEPER_PRIVATE_KEY not configured');
  const { client } = keeperWalletClient(privateKey);
  const distributor = await getTaxDistributorAddress();
  if (!isConfiguredAddress(distributor)) throw new Error('TAX_DISTRIBUTOR_ADDRESS not configured');

  // 预检：低于链上阈值时给出友好错误（合约内也会 revert）
  const [quoteOut, minExecute] = await Promise.all([
    chainPublicClient.readContract({
      address: distributor as Address,
      abi: taxDistributorAbi,
      functionName: 'quoteUsdtOut',
    }),
    chainPublicClient.readContract({
      address: distributor as Address,
      abi: taxDistributorAbi,
      functionName: 'minExecuteUsdt',
    }),
  ]);
  if (quoteOut < minExecute) {
    throw new Error(`BELOW_THRESHOLD: quoted ${formatUnits(quoteOut, USDT_DECIMALS)} USDT < min ${formatUnits(minExecute, USDT_DECIMALS)} USDT`);
  }

  const hash = await client.writeContract({
    address: distributor as Address,
    abi: taxDistributorAbi,
    functionName: 'execute',
  });
  const receipt = await waitForTransaction(hash);

  const distributedLogs = parseEventLogs({
    abi: taxDistributorAbi,
    logs: receipt.logs,
    eventName: 'Distributed',
  });
  if (!distributedLogs.length) throw new Error('execute succeeded but Distributed event not found');
  const event = distributedLogs[0].args;
  const nodePoolAmount = new Decimal(formatUnits(event.hotWalletAmount, USDT_DECIMALS));

  // 创世分红部分已由合约转入分红热钱包，这里按当时创世名单均分记账进链下余额
  const nodes = await prisma.genesis_node.findMany({ where: { qualified: true }, orderBy: { rank: 'asc' } });
  let creditedNodes = 0;
  const totalShares = nodes.reduce((sum, node) => sum + node.shares, 0);
  if (nodes.length && totalShares > 0 && nodePoolAmount.gt(0)) {
    const perShare = nodePoolAmount.div(totalShares);
    for (const node of nodes) {
      const share = perShare.times(node.shares);
      await prisma.$transaction(async (tx) => {
        await tx.reward_flow.create({
          data: {
            user_address: node.user_address,
            from_address: distributor,
            source_type: RewardType.NODE_DIVIDEND,
            amount: share,
            amount_usdt: share,
            asset: TokenType.USDT,
            tx_hash: hash,
            dedupe_key: `NODE_DIVIDEND:${hash}:${node.user_address}`,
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
    txHash: hash,
    soldKtb: formatUnits(event.ktbSold, KTB_DECIMALS),
    receivedUsdt: formatUnits(event.usdtReceived, USDT_DECIMALS),
    ecosystemAmount: formatUnits(event.ecosystemAmount, USDT_DECIMALS),
    designatedAmount: formatUnits(event.designatedAmount, USDT_DECIMALS),
    hotWalletAmount: nodePoolAmount.toFixed(),
    creditedNodes,
  };
}

export async function autoTaxConversion() {
  // cron 自动触发版：未配置或低于链上阈值时安静跳过，不报错
  const distributor = await getTaxDistributorAddress();
  if (!isConfiguredAddress(distributor)) return { status: 'skipped', reason: 'TAX_DISTRIBUTOR_ADDRESS not configured' };
  if (!getTaxConversionPrivateKey()) return { status: 'skipped', reason: 'keeper key not configured' };

  const [quoteOut, minExecute] = await Promise.all([
    chainPublicClient.readContract({
      address: distributor as Address,
      abi: taxDistributorAbi,
      functionName: 'quoteUsdtOut',
    }).catch(() => 0n),
    chainPublicClient.readContract({
      address: distributor as Address,
      abi: taxDistributorAbi,
      functionName: 'minExecuteUsdt',
    }).catch(() => 0n),
  ]);
  if (!minExecute) return { status: 'skipped', reason: 'distributor not reachable' };
  if (quoteOut < minExecute) {
    return { status: 'skipped', reason: 'below_threshold', quotedUsdt: formatUnits(quoteOut, USDT_DECIMALS) };
  }
  return executeTaxConversion();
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
