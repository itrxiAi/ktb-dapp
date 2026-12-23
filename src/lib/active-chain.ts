import { bsc, polygon } from 'viem/chains';
import type { Chain } from 'viem';

// 当前链由 NEXT_PUBLIC_CHAIN 驱动（'bsc' | 默认 polygon）。
// 本模块为同构模块：客户端（wagmi 配置、页面）与服务端（chain.ts）共用，
// 不得引入任何 server-only 依赖。
export const ACTIVE_CHAIN: Chain = (process.env.NEXT_PUBLIC_CHAIN || '').toLowerCase() === 'bsc' ? bsc : polygon;
export const ACTIVE_CHAIN_ID = ACTIVE_CHAIN.id;

// USDT（或测试替代代币）的小数位：Polygon 真 USDT 为 6，测试代币通常为 18。
export const USDT_DECIMALS = Number(process.env.NEXT_PUBLIC_USDT_DECIMAL) || 6;

export function getActiveChainRpcUrl() {
  return process.env.NEXT_PUBLIC_CHAIN_RPC_URL || undefined;
}
