import prisma from '@/lib/prisma';
import { DEFAULT_NODE_PHASES, POLYGON_USDT_ADDRESS, PROD_ENV, QUICKSWAP_V2_ROUTER, ZERO_ADDRESS } from '@/constants';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/config.ts is server-only');
}

const cache = new Map<string, { value: string; expiresAt: number }>();
const CONFIG_CACHE_MS = 30_000;

export function getEnvironment() {
  return process.env.NODE_ENV || PROD_ENV;
}

export async function getConfigValue(key: string, fallback = ''): Promise<string> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const row = await prisma.config.findUnique({ where: { key } });
  const value = row?.value ?? process.env[key] ?? fallback;
  cache.set(key, { value, expiresAt: Date.now() + CONFIG_CACHE_MS });
  return value;
}

export async function setConfigValue(key: string, value: string) {
  await prisma.config.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
  cache.delete(key);
}

export async function getNumberConfig(key: string, fallback: number) {
  const value = await getConfigValue(key);
  const parsed = Number(value);
  return Number.isFinite(parsed) && value !== '' ? parsed : fallback;
}

export async function getJsonConfig<T>(key: string, fallback: T): Promise<T> {
  const value = await getConfigValue(key);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function getKtbTokenAddress() {
  return (await getConfigValue('KTB_TOKEN_ADDRESS', process.env.NEXT_PUBLIC_KTB_TOKEN_ADDRESS || ZERO_ADDRESS)).toLowerCase();
}

export async function getStakingContractAddress() {
  return (await getConfigValue('KTB_STAKING_ADDRESS', process.env.NEXT_PUBLIC_KTB_STAKING_ADDRESS || ZERO_ADDRESS)).toLowerCase();
}

export async function getKtbUsdtPairAddress() {
  return (await getConfigValue('KTB_USDT_PAIR_ADDRESS', process.env.NEXT_PUBLIC_KTB_USDT_PAIR_ADDRESS || ZERO_ADDRESS)).toLowerCase();
}

export async function getQuickSwapRouterAddress() {
  return (await getConfigValue('QUICKSWAP_ROUTER_ADDRESS', QUICKSWAP_V2_ROUTER)).toLowerCase();
}

export async function getCollectionWalletAddress() {
  return (await getConfigValue('COLLECTION_WALLET_ADDRESS', process.env.NEXT_PUBLIC_COLLECTION_WALLET_ADDRESS || ZERO_ADDRESS)).toLowerCase();
}

export async function getWithdrawWalletAddress() {
  return (await getConfigValue('WITHDRAW_WALLET_ADDRESS', process.env.NEXT_PUBLIC_WITHDRAW_WALLET_ADDRESS || ZERO_ADDRESS)).toLowerCase();
}

export async function getEcosystemWalletAddress() {
  return (await getConfigValue('ECOSYSTEM_WALLET_ADDRESS', ZERO_ADDRESS)).toLowerCase();
}

export async function getDesignatedWalletAddress() {
  return (await getConfigValue('DESIGNATED_WALLET_ADDRESS', ZERO_ADDRESS)).toLowerCase();
}

export async function getUsdtTokenAddress() {
  return (await getConfigValue('POLYGON_USDT_ADDRESS', POLYGON_USDT_ADDRESS)).toLowerCase();
}

export async function getUcardUrl() {
  return await getConfigValue('UCARD_URL', process.env.NEXT_PUBLIC_UCARD_URL || '');
}

export async function getNodeSaleStartAt() {
  const value = await getConfigValue('NODE_SALE_START_AT', process.env.NEXT_PUBLIC_NODE_SALE_START_AT || '');
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

export interface NodePhaseConfig {
  phase: number;
  startDay: number;
  endDay: number;
  discount180: number;
  discount360: number;
}

export async function getNodePhaseConfigs(): Promise<NodePhaseConfig[]> {
  return await getJsonConfig<NodePhaseConfig[]>('NODE_PHASES', [...DEFAULT_NODE_PHASES]);
}

export async function getTaxConversionThresholdUsdt() {
  return await getNumberConfig('TAX_CONVERSION_THRESHOLD_USDT', 50);
}

export async function getWithdrawFeeRatio() {
  return await getNumberConfig('WITHDRAW_FEE_RATIO', 0);
}

export async function getCronConfig(key: string, fallback: string) {
  return await getConfigValue(key, fallback);
}

export function clearConfigCache() {
  cache.clear();
}
