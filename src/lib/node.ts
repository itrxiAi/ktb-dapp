import Decimal from 'decimal.js';
import prisma from '@/lib/prisma';
import { getCollectionWalletAddress, getKtbTokenAddress, getNodeDailyRate, getNodeDailyRateEnabled, getNodePhaseConfigs, getPairUsdtAddress } from '@/lib/config';
import { USDT_DECIMALS } from '@/lib/active-chain';
import { GENESIS_NODE_CAPACITY, GENESIS_NODE_THRESHOLD_USDT, NODE_PERIOD_DAYS, NODE_SALE_START_AT } from '@/constants';
import { isConfiguredAddress, verifyErc20Transfer } from '@/lib/chain';
import { getUserByAddress } from '@/lib/user';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/node.ts is server-only');
}

export async function getCurrentNodePhase(at = new Date()) {
  const phases = await getNodePhaseConfigs();
  const saleStart = new Date(NODE_SALE_START_AT);
  const day = Math.floor((at.getTime() - saleStart.getTime()) / 86_400_000);
  const phase = phases.find((item) => day >= item.startDay && day < item.endDay);
  if (!phase) throw new Error('NODE_SALE_ENDED');
  return phase;
}

/**
 * 节点订单入库共享核心：写订阅 + 创世累积/份额授予，一个事务完成。
 * 用户通道（createNodeSubscription）与管理员/迁移通道（createNodeSubscriptionManual）共用。
 */
export async function insertNodeSubscription(params: {
  address: string;
  chainOrderId: string;
  phase: number;
  periodDays: number;
  investUsdt: Decimal;
  totalValueUsdt: Decimal;
  dailyRelease: Decimal;
  discount: Decimal;
  startAt: Date;
}) {
  const address = params.address.toLowerCase();
  const amount = params.investUsdt;
  return await prisma.$transaction(async (tx) => {
    const subscription = await tx.node_subscription.create({
      data: {
        user_address: address,
        chain_order_id: params.chainOrderId.toLowerCase(),
        phase: params.phase,
        period_days: params.periodDays,
        discount: params.discount,
        invest_usdt: amount,
        total_value_usdt: params.totalValueUsdt,
        daily_release: params.dailyRelease,
        start_at: params.startAt,
      },
    });

    const genesis = await tx.genesis_node.upsert({
      where: { user_address: address },
      create: { user_address: address, accumulated: amount },
      update: { accumulated: { increment: amount } },
    });
    const accumulated = new Decimal(genesis.accumulated.toString());
    // 份数制：累计投入每满 5 万 U 占 1 份创世节点，全局限 300 份，单地址可占多份
    const entitledShares = accumulated.div(GENESIS_NODE_THRESHOLD_USDT).floor().toNumber();
    const pendingShares = entitledShares - genesis.shares;
    if (pendingShares > 0) {
      // 名额按人头：300 个创世【地址】，席位满后新地址不再授予；
      // 份数不限量——每满 5 万 U 一份，仅作结算权重（已达标者持续累积）
      const firstTime = genesis.shares === 0;
      let granted = pendingShares;
      let rank: number | undefined;
      if (firstTime) {
        const qualifiedCount = await tx.genesis_node.count({ where: { qualified: true } });
        if (qualifiedCount >= GENESIS_NODE_CAPACITY) granted = 0;
        else rank = qualifiedCount + 1;
      }
      if (granted > 0) {
        await tx.genesis_node.update({
          where: { user_address: address },
          data: {
            shares: { increment: granted },
            qualified: true,
            ...(rank !== undefined ? { rank } : {}),
          },
        });
      }
    }

    return subscription;
  });
}

/**
 * 管理员/迁移通道建订单：免签名、免链上付款核验，金额与额度由调用方显式给定。
 * chainOrderId 全局唯一，迁移时用老系统购买 tx 做幂等键。
 */
export async function createNodeSubscriptionManual(params: {
  address: string;
  chainOrderId: string;
  investUsdt: string | number;
  totalValueUsdt: string | number;
  periodDays: number;
  phase: number;
  discount?: string | number;
  startAt?: Date;
}) {
  const address = params.address.toLowerCase();
  const amount = new Decimal(params.investUsdt);
  const totalValue = new Decimal(params.totalValueUsdt);
  if (!NODE_PERIOD_DAYS.includes(params.periodDays as 180 | 360)) throw new Error('INVALID_PERIOD');
  if (amount.lte(0)) throw new Error('INVALID_AMOUNT');
  if (totalValue.lt(amount)) throw new Error('INVALID_TOTAL_VALUE');
  if (!/^0x[a-fA-F0-9]{64}$/.test(params.chainOrderId)) throw new Error('INVALID_TRANSACTION');
  if (!Number.isInteger(params.phase) || params.phase < 1) throw new Error('INVALID_PHASE');

  const existing = await prisma.node_subscription.findUnique({ where: { chain_order_id: params.chainOrderId.toLowerCase() } });
  if (existing) throw new Error('TRANSACTION_ALREADY_USED');

  const user = await getUserByAddress(address);
  if (!user) throw new Error('USER_NOT_FOUND');

  const dailyRelease = (await getNodeDailyRateEnabled())
    ? amount.times(await getNodeDailyRate(params.periodDays))
    : totalValue.div(params.periodDays);

  return await insertNodeSubscription({
    address,
    chainOrderId: params.chainOrderId,
    phase: params.phase,
    periodDays: params.periodDays,
    investUsdt: amount,
    totalValueUsdt: totalValue,
    dailyRelease,
    discount: params.discount != null ? new Decimal(params.discount) : amount.div(totalValue),
    startAt: params.startAt ?? new Date(),
  });
}

export async function createNodeSubscription(params: {
  address: string;
  txHash: string;
  amount: string | number;
  periodDays: number;
}) {
  const address = params.address.toLowerCase();
  const amount = new Decimal(params.amount);
  if (!NODE_PERIOD_DAYS.includes(params.periodDays as 180 | 360)) throw new Error('INVALID_PERIOD');
  if (amount.lte(0)) throw new Error('INVALID_AMOUNT');
  if (!/^0x[a-fA-F0-9]{64}$/.test(params.txHash)) throw new Error('INVALID_TRANSACTION');

  const existing = await prisma.node_subscription.findUnique({ where: { chain_order_id: params.txHash.toLowerCase() } });
  if (existing) throw new Error('TRANSACTION_ALREADY_USED');

  const user = await getUserByAddress(address);
  if (!user) throw new Error('USER_NOT_FOUND');
  const [collectionWallet, usdtAddress] = await Promise.all([getCollectionWalletAddress(), getPairUsdtAddress()]);
  if (!isConfiguredAddress(collectionWallet) || !isConfiguredAddress(usdtAddress)) {
    throw new Error('NODE_CONFIG_NOT_READY');
  }
  await verifyErc20Transfer({
    txHash: params.txHash,
    tokenAddress: usdtAddress,
    expectedFrom: address,
    expectedTo: collectionWallet,
    expectedAmount: amount,
    decimals: USDT_DECIMALS,
  });

  const phase = await getCurrentNodePhase();
  const discount = new Decimal(params.periodDays === 180 ? phase.discount180 : phase.discount360);
  const totalValue = amount.div(discount);
  const dailyRelease = (await getNodeDailyRateEnabled())
    ? amount.times(await getNodeDailyRate(params.periodDays))
    : totalValue.div(params.periodDays);

  return await insertNodeSubscription({
    address,
    chainOrderId: params.txHash,
    phase: phase.phase,
    periodDays: params.periodDays,
    investUsdt: amount,
    totalValueUsdt: totalValue,
    dailyRelease,
    discount,
    startAt: new Date(),
  });
}

export async function getNodeOverview(address?: string) {
  const normalized = address?.toLowerCase();
  const [collectionWallet, usdtTokenAddress, ktbTokenAddress, phases, saleStart, qualifiedCount, subscriptions, genesis] = await Promise.all([
    getCollectionWalletAddress(),
    getPairUsdtAddress(),
    getKtbTokenAddress(),
    getNodePhaseConfigs(),
    Promise.resolve(new Date(NODE_SALE_START_AT)),
    prisma.genesis_node.count({ where: { qualified: true } }),
    normalized
      ? prisma.node_subscription.findMany({ where: { user_address: normalized }, orderBy: { created_at: 'desc' } })
      : Promise.resolve([]),
    normalized ? prisma.genesis_node.findUnique({ where: { user_address: normalized } }) : Promise.resolve(null),
  ]);

  let releaseLogs: unknown[] = [];
  let phaseSummaries: unknown[] = [];
  if (normalized && subscriptions.length) {
    const logs = await prisma.node_release_log.findMany({
      where: { subscription_id: { in: subscriptions.map((item) => item.id) } },
      orderBy: { executed_at: 'desc' },
    });
    releaseLogs = logs.slice(0, 100);

    // 今日边界按北京时间日历日（释放每天北京 09:00 执行，executed_at 落在当天）
    const shifted = new Date(Date.now() + 8 * 3_600_000);
    const beijingDayStart = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 8 * 3_600_000);

    const byPhase = new Map<number, { phase: number; investUsdt: Decimal; totalValueUsdt: Decimal; todayReleasedToken: Decimal; claimableToken: Decimal }>();
    for (const sub of subscriptions) {
      if (!byPhase.has(sub.phase)) {
        byPhase.set(sub.phase, {
          phase: sub.phase,
          investUsdt: new Decimal(0),
          totalValueUsdt: new Decimal(0),
          todayReleasedToken: new Decimal(0),
          claimableToken: new Decimal(0),
        });
      }
      const bucket = byPhase.get(sub.phase)!;
      bucket.investUsdt = bucket.investUsdt.plus(sub.invest_usdt.toString());
      bucket.totalValueUsdt = bucket.totalValueUsdt.plus(sub.total_value_usdt.toString());
      for (const log of logs.filter((item) => item.subscription_id === sub.id)) {
        if (!log.claimed) bucket.claimableToken = bucket.claimableToken.plus(log.release_token.toString());
        if (new Date(log.executed_at).getTime() >= beijingDayStart.getTime()) {
          bucket.todayReleasedToken = bucket.todayReleasedToken.plus(log.release_token.toString());
        }
      }
    }
    phaseSummaries = [...byPhase.values()].sort((a, b) => a.phase - b.phase);
    // KTB 未配置时币价不存在，今日/可领取代币无从计算，归零展示；
    // 释放任务本身在价格不可用时也会跳过，配置恢复后累计行重新可见
    if (!isConfiguredAddress(ktbTokenAddress)) {
      for (const bucket of phaseSummaries as { todayReleasedToken: Decimal; claimableToken: Decimal }[]) {
        bucket.todayReleasedToken = new Decimal(0);
        bucket.claimableToken = new Decimal(0);
      }
    }
  }

  return {
    collectionWallet,
    usdtTokenAddress,
    phases,
    saleStartAt: saleStart?.toISOString() || null,
    qualifiedCount,
    capacity: GENESIS_NODE_CAPACITY,
    thresholdUsdt: GENESIS_NODE_THRESHOLD_USDT,
    subscriptions,
    genesis,
    releaseLogs,
    phaseSummaries,
  };
}
