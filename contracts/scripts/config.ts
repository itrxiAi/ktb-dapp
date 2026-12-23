import { ethers } from 'hardhat';

export interface KtbConfig {
  name: string;
  symbol: string;
  initialSupply: bigint;
  initialHolder: string;
  taxWallet: string;
  hotWallet: string;
  treasury: string;
  owner: string;
  burner: string;
  poolFloor: bigint;
  sellTaxBps: number;
}

export interface StakingConfig {
  usdt: string;
  router: string;
  owner: string;
  baseAprBps: [number, number, number];
  bonusAprBps: [number, number, number];
  turboRatioBps: number;
}

export function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing env var: ${key}`);
  return value;
}

export function normalizeAddress(value: string, label: string): string {
  try {
    return ethers.getAddress(value);
  } catch {
    throw new Error(`Invalid address for ${label}: ${value}`);
  }
}

export function optionalEnvAddress(key: string): string | undefined {
  const value = process.env[key];
  return value ? normalizeAddress(value, key) : undefined;
}

function envNumber(key: string, defaultValue: number): number {
  return Number(process.env[key] ?? defaultValue);
}

export function ktbConfig(deployer: string): KtbConfig {
  const owner = normalizeAddress(process.env.KTB_OWNER ?? deployer, 'KTB_OWNER');
  return {
    name: process.env.KTB_NAME ?? 'ktb-test',
    symbol: process.env.KTB_SYMBOL ?? 'ktb-test',
    initialSupply: BigInt(process.env.KTB_INITIAL_SUPPLY ?? '210000000'),
    initialHolder: normalizeAddress(process.env.KTB_INITIAL_HOLDER ?? deployer, 'KTB_INITIAL_HOLDER'),
    taxWallet: normalizeAddress(required('KTB_TAX_WALLET'), 'KTB_TAX_WALLET'),
    hotWallet: normalizeAddress(process.env.KTB_HOT_WALLET ?? deployer, 'KTB_HOT_WALLET'),
    treasury: normalizeAddress(process.env.KTB_TREASURY ?? deployer, 'KTB_TREASURY'),
    owner,
    burner: normalizeAddress(process.env.KTB_BURNER ?? owner, 'KTB_BURNER'),
    poolFloor: ethers.parseUnits(process.env.KTB_POOL_FLOOR ?? '21000000', 18),
    sellTaxBps: envNumber('KTB_SELL_TAX_BPS', 600),
  };
}

export function stakingConfig(deployer: string): StakingConfig {
  return {
    usdt: normalizeAddress(required('USDT_ADDRESS'), 'USDT_ADDRESS'),
    router: normalizeAddress(required('QUICKSWAP_ROUTER'), 'QUICKSWAP_ROUTER'),
    owner: normalizeAddress(process.env.STAKING_OWNER ?? process.env.KTB_OWNER ?? deployer, 'STAKING_OWNER'),
    baseAprBps: [
      envNumber('STAKE_BASE_APR_FLEXIBLE_BPS', 0),
      envNumber('STAKE_BASE_APR_FIXED_180_BPS', 0),
      envNumber('STAKE_BASE_APR_FIXED_360_BPS', 0),
    ],
    bonusAprBps: [
      envNumber('STAKE_BONUS_APR_FLEXIBLE_BPS', 0),
      envNumber('STAKE_BONUS_APR_FIXED_180_BPS', 0),
      envNumber('STAKE_BONUS_APR_FIXED_360_BPS', 0),
    ],
    turboRatioBps: envNumber('TURBO_RATIO_BPS', 10_000),
  };
}

export function ktbConstructorArgs(config: KtbConfig): unknown[] {
  return [
    config.name,
    config.symbol,
    config.initialSupply,
    config.initialHolder,
    config.taxWallet,
    config.hotWallet,
    config.treasury,
    config.owner,
    config.burner,
    config.poolFloor,
    config.sellTaxBps,
  ];
}

export function stakingInitializerArgs(ktbAddress: string, pairAddress: string, config: StakingConfig): unknown[] {
  return [
    ktbAddress,
    config.usdt,
    config.router,
    pairAddress,
    config.owner,
    config.baseAprBps,
    config.bonusAprBps,
    config.turboRatioBps,
  ];
}
