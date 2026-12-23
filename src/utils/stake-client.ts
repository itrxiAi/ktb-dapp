// Client-side helpers shared by the stake / longterm stake / turbine pages.
// Thin wrappers around the centralized backend API plus formatting utilities.

export interface StakeRateBps {
  base: number;
  bonus: number;
  total: number;
}

export interface StakeInfo {
  totalStaking: number | string;
  activeOrders: number;
  activeUsers?: number;
  byType: unknown;
  totalBlockRewards: number | string;
  rates: Record<string, StakeRateBps | undefined>;
  collectionWallet: string | null;
  ktbTokenAddress: string | null;
  tokenPrice: string | null;
}

export interface StakeOrderEnriched {
  id: number;
  chain_order_id: string;
  user_address: string;
  stake_type: 'FLEXIBLE' | 'FIXED_180' | 'FIXED_360';
  amount: string | number;
  status: 'ACTIVE' | 'REDEEMING' | 'CLOSED';
  start_at: string;
  end_at: string | null;
  created_at: string;
  remainingPrincipal: string | number;
  initialAmount: string | number;
  redeemedAmount: string | number;
  accruedReward: string | number;
  claimedReward: string | number;
  unclaimedReward: string | number;
  redeemablePrincipal: string | number;
  elapsedPeriods: number;
  settledPeriods: number;
  canRedeem: boolean;
}

export interface StakeSummary {
  activeStaked: string | number;
  totalUnclaimed: string | number;
  totalClaimed: string | number;
  totalRedeemable: string | number;
}

export interface UserStakeData {
  orders: StakeOrderEnriched[];
  rewards: unknown[];
  summary: StakeSummary;
}

export interface EnvInfo {
  chainId: number;
  tokenAddress: string | null;
  ktbAddress: string | null;
  usdtAddress: string | null;
  quickSwapRouter: string | null;
  quickSwapRouterAddress: string | null;
  collectionWallet: string | null;
  tokenDecimals: number;
  usdtDecimals: number;
  nodePaymentConfirmations: number;
}

export interface TurboClaimRecord {
  id: number;
  amount: string | number;
  tx_hash: string | null;
  created_at: string;
  status: string;
}

export interface SwapOrderRecord {
  id: number;
  payment_tx_hash: string;
  usdt_amount: string | number;
  pool_price: string | number;
  ktb_amount: string | number;
  turbo_claimed: string | number;
  status: string;
  created_at: string;
  delivery_status: string | null;
  delivery_tx_hash: string | null;
  delivery_error: string | null;
}

export interface TurboQuota {
  totalBought: string | number;
  totalTurboClaimed: string | number;
  availableQuota: string | number;
}

export function toNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function floorToDecimals(value: number, decimals = 6): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const factor = 10 ** decimals;
  return Math.floor((value + Number.EPSILON) * factor) / factor;
}

/** Trimmed fixed-decimal format, e.g. formatToken(12.5, 4) -> "12.5". */
export function formatToken(value: unknown, digits = 4): string {
  const n = toNum(value);
  if (!Number.isFinite(n)) return '--';
  return String(parseFloat(n.toFixed(digits)));
}

/** Thousands-separated format for large totals. */
export function formatTotal(value: unknown, digits = 2): string {
  const n = toNum(value);
  if (!Number.isFinite(n)) return '--';
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatTime(input: string | null | undefined): string {
  if (!input) return '--';
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '--';
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function fetchJson(url: string) {
  const response = await fetch(url);
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error || `請求失敗（${response.status}）`);
  }
  return result;
}

export async function fetchStakeInfo(): Promise<StakeInfo | null> {
  try {
    return (await fetchJson('/api/info/stake')) as StakeInfo;
  } catch {
    return null;
  }
}

export async function fetchUserStake(address: string): Promise<UserStakeData | null> {
  try {
    const result = await fetchJson(`/api/user/stake?address=${address}`);
    return (result?.data ?? null) as UserStakeData | null;
  } catch {
    return null;
  }
}

export async function fetchEnvInfo(): Promise<EnvInfo | null> {
  try {
    return (await fetchJson('/api/info/env')) as EnvInfo;
  } catch {
    return null;
  }
}

export async function fetchTokenPrice(): Promise<number | null> {
  try {
    const result = await fetchJson('/api/token/price/info');
    const price = Number(result?.data?.currentPrice);
    return Number.isFinite(price) && price > 0 ? price : null;
  } catch {
    return null;
  }
}

export async function fetchTurboClaims(address: string): Promise<TurboClaimRecord[]> {
  try {
    const result = await fetchJson(`/api/user/turbo?address=${address}`);
    return Array.isArray(result?.data) ? (result.data as TurboClaimRecord[]) : [];
  } catch {
    return [];
  }
}

export async function fetchSwapOrders(address: string): Promise<SwapOrderRecord[]> {
  try {
    const result = await fetchJson(`/api/swap/orders?address=${address}`);
    return Array.isArray(result?.data) ? (result.data as SwapOrderRecord[]) : [];
  } catch {
    return [];
  }
}

export async function fetchTurboQuota(address: string): Promise<TurboQuota | null> {
  try {
    const result = await fetchJson(`/api/turbo/claim?address=${address}`);
    return (result?.data ?? null) as TurboQuota | null;
  } catch {
    return null;
  }
}

/** Returns true when the signed-in backend user exists (wallet login + referral binding done). */
export async function checkUserInitialized(address: string): Promise<boolean> {
  try {
    const result = await fetchJson(`/api/user/info?address=${address}`);
    return Boolean(result?.address);
  } catch {
    return false;
  }
}

const RETRYABLE_PATTERN = /confirmations|missing or failed|not yet|future/i;

/**
 * POST a signed payload, retrying a few times when the backend reports the chain
 * transaction is not yet confirmed (RPC confirmation lag).
 */
export async function postWithRetry(
  url: string,
  payload: Record<string, unknown>,
  attempts = 3,
  delayMs = 3000,
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  let lastError = '提交失敗，請重試';
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result?.success !== false) {
        return { ok: true, data: result?.data };
      }
      lastError = result?.error || lastError;
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
    if (!RETRYABLE_PATTERN.test(lastError) || attempt === attempts - 1) break;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return { ok: false, error: lastError };
}

/** Map raw errors (wallet rejection etc.) to readable Traditional Chinese messages. */
export function readableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/reject|denied|cancel|user disapproved/i.test(raw)) return '您已取消操作';
  if (/insufficient funds/i.test(raw)) return '錢包餘額不足以支付交易與手續費';
  return raw.length > 120 ? `${raw.slice(0, 120)}…` : raw;
}
