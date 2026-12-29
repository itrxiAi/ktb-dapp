export const DEV_ENV = 'development';
export const PROD_ENV = 'production';

export const POLYGON_CHAIN_ID = 137;
export const POLYGON_USDT_ADDRESS = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F' as const;
export const POLYGON_USDT_DECIMALS = 6;
export const KTB_DECIMALS = 18;
export const QUICKSWAP_V2_ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff' as const;
export const QUICKSWAP_V2_FACTORY = '0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32' as const;
// Vault holding real USDT that pays out 1:1 when FakeUSDT leaves the KTB/USDT pair
// (i.e. when a user sells KTB). If its real-USDT balance is insufficient the swap reverts.

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as const;

// Canonical fallback chain addresses. The runtime source of truth is the config table
// (editable in admin); these constants only apply when a key has no config row.
export const KTB_TOKEN_ADDRESS = '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39' as const;
export const PAIR_USDT_ADDRESS = '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac' as const;
export const KTB_USDT_PAIR_ADDRESS = '0xc97312fFb5A84e522BA1fB56270DE2b2171D4c2E' as const;
export const COLLECTION_WALLET_ADDRESS = '0x4e6B8bc114051001421abeD350bfcA6d8690d3B1' as const;
export const TAX_DISTRIBUTOR_ADDRESS = '0xf73878F576dC24640Ce3B918B807a3474a233ebe' as const;
export const ROOT_USER_ADDRESS = '0xcdC0f0f84a296a69946a64a69F127847B16C8880' as const;

export const MAX_TIMESTAMP_GAP_MS = 20_000;
export const MAX_REQUESTS_PER_SECOND = 20;
export const CHAIN_CONFIRMATIONS = 128;
export const NODE_PAYMENT_DEFAULT_CONFIRMATIONS = 2;

export const USER_INIT = 'USER_INIT' as const;
export const NODE_SUBSCRIBE = 'NODE_SUBSCRIBE' as const;
export const NODE_CLAIM = 'NODE_CLAIM' as const;
export const WITHDRAW_OPERATION = 'WITHDRAW' as const;
export const STAKE_SUBMIT = 'STAKE_SUBMIT' as const;
export const STAKE_REDEEM = 'STAKE_REDEEM' as const;
export const TURBO_CLAIM = 'TURBO_CLAIM' as const;
export const SWAP_BUY = 'SWAP_BUY' as const;
export const SWAP_SELL = 'SWAP_SELL' as const;

export const OTC_SWAP_MIN_USDT = 1;
export const OTC_SWAP_MAX_USDT = 100_000;
export const OTC_SELL_FEE_BPS_DEFAULT = 600;
export const OTC_SWAP_TRANSACTION_PREFIX = 'OTC_SWAP_DELIVERY:' as const;
export const SWAP_ORDER_PENDING = 'PENDING' as const;
export const SWAP_ORDER_COMPLETED = 'COMPLETED' as const;
export const SWAP_ORDER_FAILED = 'FAILED' as const;

// Virtual card application entry (CoinPay). TODO: replace with the final referral URL.
export const COINPAY_APPLY_URL = 'https://www.coinepay.net/login' as const;

// Centralized staking timing: interest accrues per full 6h period, 1460 periods per year.
export const STAKE_PERIOD_MS = 6 * 60 * 60 * 1000;
export const STAKE_PERIODS_PER_YEAR = 1460;
export const STAKE_FLEXIBLE_LOCK_MS = 24 * 60 * 60 * 1000;
export const STAKE_FIXED_TERM_DAYS = { FIXED_180: 180, FIXED_360: 360 } as const;
// Per-period rewards are floored to the token's smallest unit (18 decimals) to mirror
// on-chain integer math and avoid infinite compounding dust.
export const STAKE_REWARD_DECIMALS = 18;

export const TASK_RUNNING = 'running' as const;
export const TASK_COMPLETED = 'completed' as const;

export const VALID_HOLDING_THRESHOLD_USDT = 100;
export const MAX_DIRECT_REFERRALS = 30;
export const GENESIS_NODE_THRESHOLD_USDT = 50_000;
export const GENESIS_NODE_CAPACITY = 300;

export const GENERATION_REWARD_TIERS = [
  { investmentUsdt: 100, requiredReferrals: 1, generation: 1, rate: 0.15 },
  { investmentUsdt: 200, requiredReferrals: 2, generation: 2, rate: 0.10 },
  { investmentUsdt: 500, requiredReferrals: 3, generation: 3, rate: 0.06 },
  { investmentUsdt: 800, requiredReferrals: 4, generation: 4, rate: 0.05 },
  { investmentUsdt: 1000, requiredReferrals: 5, generation: 5, rate: 0.04 },
  { investmentUsdt: 1500, requiredReferrals: 6, generation: 6, rate: 0.04 },
  { investmentUsdt: 2000, requiredReferrals: 7, generation: 7, rate: 0.04 },
  { investmentUsdt: 3000, requiredReferrals: 8, generation: 8, rate: 0.04 },
  { investmentUsdt: 5000, requiredReferrals: 9, generation: 9, rate: 0.02 },
  { investmentUsdt: 8000, requiredReferrals: 10, generation: 10, rate: 0.02 },
  { investmentUsdt: 10000, requiredReferrals: 11, generation: 11, rate: 0.02 },
] as const;

export const GENERATION_RATES: Record<number, number> = {
  1: 0.15,
  2: 0.10,
  3: 0.06,
  4: 0.05,
  5: 0.04,
  6: 0.04,
  7: 0.04,
  8: 0.04,
  9: 0.02,
  10: 0.02,
  11: 0.02,
};

export const TEAM_LEVEL_RATES: Record<number, number> = {
  1: 0.05,
  2: 0.10,
  3: 0.15,
  4: 0.20,
  5: 0.25,
  6: 0.30,
  7: 0.35,
  8: 0.40,
  9: 0.45,
  10: 0.50,
};

export const TEAM_LINE_HOLDING_THRESHOLDS: Record<number, number> = {
  1: 30_000,
  2: 80_000,
  3: 150_000,
  4: 300_000,
  5: 500_000,
  6: 800_000,
};

export const NODE_PERIOD_DAYS = [180, 360] as const;
// Node sale start time — fixed launch parameter; all phase-ladder day counting derives from this.
export const NODE_SALE_START_AT = '2026-10-29T20:30:00+08:00' as const;
// Genesis node recruitment lasts 60 days from the sale start; the homepage countdown derives its deadline from this.
// 创世倒计时口径（实测原站 www.ktblock.com 前端+合约双重验证）：
//   原站倒计时终点 = 合约 phaseInfo[1]（当前阶段结束时刻），随翻期滚动。
//   开售 10/29 20:30(+08)（当天由 16:00 推迟至此，saleStart 因此被改写）；
//   30 天一个阶段、共三阶段，三期 2027-01-27 20:30 结束后倒计时归零。
export const GENESIS_SALE_START_MS = new Date('2026-10-29T20:30:00+08:00').getTime();
export const GENESIS_PHASE_MS = 30 * 86_400_000;
export const GENESIS_SALE_FINAL_END_MS = GENESIS_SALE_START_MS + 3 * GENESIS_PHASE_MS;

/** 当前阶段结束时刻（滚动），最晚不超过三期结束 */
export function genesisPhaseEndMs(now: number): number {
  const elapsed = Math.max(0, now - GENESIS_SALE_START_MS);
  const phases = Math.max(1, Math.ceil(elapsed / GENESIS_PHASE_MS));
  return Math.min(GENESIS_SALE_START_MS + phases * GENESIS_PHASE_MS, GENESIS_SALE_FINAL_END_MS);
}

export const DEFAULT_NODE_PHASES = [
  { phase: 1, startDay: 0, endDay: 30, discount180: 0.8, discount360: 0.5 },
  { phase: 2, startDay: 30, endDay: 60, discount180: 0.85, discount360: 0.6 },
  { phase: 3, startDay: 60, endDay: 90, discount180: 0.9, discount360: 0.7 },
] as const;
