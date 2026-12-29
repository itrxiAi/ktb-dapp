import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { formatUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { validateBearerToken } from '@/utils/auth';
import prisma from '@/lib/prisma';
import { getCollectionWalletAddress, getDesignatedWalletAddress, getEcosystemWalletAddress, getJsonConfig, getKtbTokenAddress, getPairUsdtAddress, getWithdrawWalletAddress, setConfigValue } from '@/lib/config';
import { chainPublicClient, isConfiguredAddress, readErc20Balance } from '@/lib/chain';
import { KTB_DECIMALS, POLYGON_USDT_DECIMALS } from '@/constants';
import { apiError } from '@/lib/api';

const WATCH_KEY = 'admin.watchWallets';

interface WatchWallet {
  address: string;
  remark: string;
}

function addressFromPrivateKey(privateKey?: string) {
  if (!privateKey) return null;
  try {
    return privateKeyToAccount(privateKey as `0x${string}`).address.toLowerCase();
  } catch {
    return null;
  }
}

async function readNativeBalance(address: string) {
  if (!isConfiguredAddress(address)) return new Decimal(0);
  try {
    const value = await chainPublicClient.getBalance({ address: address as `0x${string}` });
    return new Decimal(formatUnits(value, 18));
  } catch {
    return new Decimal(0);
  }
}

async function readWalletBalances(address: string, ktbToken: string, usdtToken: string) {
  const [matic, ktb, usdt] = await Promise.all([
    readNativeBalance(address),
    readErc20Balance(ktbToken, address, KTB_DECIMALS).catch(() => new Decimal(0)),
    readErc20Balance(usdtToken, address, POLYGON_USDT_DECIMALS).catch(() => new Decimal(0)),
  ]);
  return {
    MATIC: matic.toFixed(6),
    KTB: ktb.toFixed(4),
    USDT: usdt.toFixed(4),
  };
}

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;

  const [ktbToken, usdtToken] = await Promise.all([getKtbTokenAddress(), getPairUsdtAddress()]);

  const [collection, withdraw, ecosystem, designated] = await Promise.all([
    getCollectionWalletAddress(),
    getWithdrawWalletAddress(),
    getEcosystemWalletAddress(),
    getDesignatedWalletAddress(),
  ]);
  const systemWallets = [
    { key: 'collection', label: '归集钱包（收款）', address: collection },
    { key: 'withdraw', label: '提现钱包', address: withdraw },
    { key: 'keeper', label: 'Keeper（销毁/池子通缩）', address: addressFromPrivateKey(process.env.KEEPER_PRIVATE_KEY) || '' },
    { key: 'taxKeeper', label: 'Tax Keeper（税务转换）', address: addressFromPrivateKey(process.env.TAX_KEEPER_PRIVATE_KEY) || '' },
    { key: 'ecosystem', label: '生态钱包', address: ecosystem },
    { key: 'designated', label: '指定钱包', address: designated },
  ].filter((row) => isConfiguredAddress(row.address));

  const watchList = await getJsonConfig<WatchWallet[]>(WATCH_KEY, []);

  const seen = new Set(systemWallets.map((row) => row.address));
  const custom = watchList
    .filter((row) => isConfiguredAddress(row.address) && !seen.has(row.address.toLowerCase()))
    .map((row) => ({ ...row, address: row.address.toLowerCase() }));

  const [systemBalances, customBalances] = await Promise.all([
    Promise.all(systemWallets.map(async (row) => ({ ...row, balances: await readWalletBalances(row.address, ktbToken, usdtToken) }))),
    Promise.all(custom.map(async (row) => ({ ...row, balances: await readWalletBalances(row.address, ktbToken, usdtToken) }))),
  ]);

  // 每日入金统计：近 14 天节点认购投入 + OTC 闪兑实付（按 UTC 日聚合）
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000);
  const [nodeRows, swapRows] = await Promise.all([
    prisma.node_subscription.findMany({
      where: { created_at: { gte: since } },
      select: { created_at: true, invest_usdt: true },
    }),
    prisma.swap_order.findMany({
      where: { created_at: { gte: since }, direction: 'buy' },
      select: { created_at: true, usdt_amount: true },
    }),
  ]);
  const dailyMap = new Map<string, { nodeUsdt: Decimal; swapUsdt: Decimal; nodeCount: number; swapCount: number }>();
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const bucket = (key: string) => {
    const existing = dailyMap.get(key) || { nodeUsdt: new Decimal(0), swapUsdt: new Decimal(0), nodeCount: 0, swapCount: 0 };
    dailyMap.set(key, existing);
    return existing;
  };
  for (const row of nodeRows) {
    const item = bucket(dayKey(row.created_at));
    item.nodeUsdt = item.nodeUsdt.plus(row.invest_usdt.toString());
    item.nodeCount++;
  }
  for (const row of swapRows) {
    const item = bucket(dayKey(row.created_at));
    item.swapUsdt = item.swapUsdt.plus(row.usdt_amount.toString());
    item.swapCount++;
  }
  const dailyInflow = Array.from(dailyMap.entries())
    .map(([date, item]) => ({
      date,
      nodeUsdt: item.nodeUsdt.toFixed(2),
      swapUsdt: item.swapUsdt.toFixed(2),
      totalUsdt: item.nodeUsdt.plus(item.swapUsdt).toFixed(2),
      nodeCount: item.nodeCount,
      swapCount: item.swapCount,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return NextResponse.json({
    data: {
      systemWallets: systemBalances,
      customWallets: customBalances,
      dailyInflow,
    },
  });
}

export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const { address, remark } = await req.json();
    const normalized = String(address || '').toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(normalized)) throw new Error('INVALID_ADDRESS');
    const list = await getJsonConfig<WatchWallet[]>(WATCH_KEY, []);
    if (!list.some((row) => row.address.toLowerCase() === normalized)) {
      list.push({ address: normalized, remark: String(remark || '') });
      await setConfigValue(WATCH_KEY, JSON.stringify(list));
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, 400);
  }
}

export async function DELETE(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const normalized = (req.nextUrl.searchParams.get('address') || '').toLowerCase();
    const list = await getJsonConfig<WatchWallet[]>(WATCH_KEY, []);
    await setConfigValue(WATCH_KEY, JSON.stringify(list.filter((row) => row.address.toLowerCase() !== normalized)));
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, 400);
  }
}
