import prisma from '@/lib/prisma';
import { COLLECTION_WALLET_ADDRESS, DEFAULT_NODE_PHASES, KTB_TOKEN_ADDRESS, KTB_USDT_PAIR_ADDRESS, PAIR_USDT_ADDRESS, POLYGON_USDT_ADDRESS, PROD_ENV, QUICKSWAP_V2_ROUTER, ROOT_USER_ADDRESS, TAX_DISTRIBUTOR_ADDRESS, ZERO_ADDRESS } from '@/constants';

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
  const value = row?.value ?? fallback;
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
  return (await getConfigValue('KTB_TOKEN_ADDRESS', KTB_TOKEN_ADDRESS)).toLowerCase();
}

export async function getStakingContractAddress() {
  return (await getConfigValue('KTB_STAKING_ADDRESS', ZERO_ADDRESS)).toLowerCase();
}

export async function getKtbUsdtPairAddress() {
  return (await getConfigValue('KTB_USDT_PAIR_ADDRESS', KTB_USDT_PAIR_ADDRESS)).toLowerCase();
}

export async function getQuickSwapRouterAddress() {
  return (await getConfigValue('QUICKSWAP_ROUTER_ADDRESS', QUICKSWAP_V2_ROUTER)).toLowerCase();
}

export async function getCollectionWalletAddress() {
  return (await getConfigValue('COLLECTION_WALLET_ADDRESS', COLLECTION_WALLET_ADDRESS)).toLowerCase();
}

export async function getWithdrawWalletAddress() {
  return (await getConfigValue('WITHDRAW_WALLET_ADDRESS', ZERO_ADDRESS)).toLowerCase();
}

export async function getEcosystemWalletAddress() {
  return (await getConfigValue('ECOSYSTEM_WALLET_ADDRESS', ZERO_ADDRESS)).toLowerCase();
}

export async function getDesignatedWalletAddress() {
  return (await getConfigValue('DESIGNATED_WALLET_ADDRESS', ZERO_ADDRESS)).toLowerCase();
}

export async function getPairUsdtAddress() {
  return (await getConfigValue('PAIR_USDT_ADDRESS', PAIR_USDT_ADDRESS)).toLowerCase();
}

export async function getRealUsdtAddress() {
  return (await getConfigValue('REAL_USDT_ADDRESS', POLYGON_USDT_ADDRESS)).toLowerCase();
}

export async function getRootUserAddress() {
  return (await getConfigValue('ROOT_USER_ADDRESS', ROOT_USER_ADDRESS)).toLowerCase();
}

export async function getUcardUrl() {
  return await getConfigValue('UCARD_URL', '');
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

export async function getNodeDailyRateEnabled() {
  return (await getNumberConfig('NODE_DAILY_RATE_ENABLED', 0)) === 1;
}

export async function getNodeDailyRate(periodDays: number) {
  return await getNumberConfig(
    periodDays === 180 ? 'NODE_DAILY_RATE_180' : 'NODE_DAILY_RATE_360',
    periodDays === 180 ? 0.01 : 0.015,
  );
}

export async function getTaxDistributorAddress() {
  return (await getConfigValue('TAX_DISTRIBUTOR_ADDRESS', TAX_DISTRIBUTOR_ADDRESS)).toLowerCase();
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
