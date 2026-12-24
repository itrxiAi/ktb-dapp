import { NextResponse } from 'next/server';
import { getAddress } from 'viem';
import { erc20Abi } from '@/lib/abis';
import { chainPublicClient, isConfiguredAddress } from '@/lib/chain';
import { getJsonConfig, getKtbTokenAddress } from '@/lib/config';
import { apiError } from '@/lib/api';

/**
 * GET /api/token/holders
 * Top holders among the project-controlled address list (config key
 * HOLDER_RANK_ADDRESSES, JSON array). Balances are read live on-chain via
 * balanceOf — no block scanning, no storage table. Returns [] when KTB is not
 * configured or the list is empty, so the frontend shows its empty state.
 * `balance` is the exact raw wei value serialized as a decimal string.
 */

const CACHE_MS = 60_000;
let cache: { rows: unknown[]; expiresAt: number } | null = null;

export async function GET() {
  try {
    if (cache && cache.expiresAt > Date.now()) {
      return NextResponse.json(cache.rows, { headers: { 'Cache-Control': 'no-store' } });
    }

    const ktbToken = await getKtbTokenAddress();
    const watchList = await getJsonConfig<string[]>('HOLDER_RANK_ADDRESSES', []);
    const addresses = Array.isArray(watchList)
      ? [...new Set(watchList.filter((a) => typeof a === 'string' && isConfiguredAddress(a)).map((a) => a.toLowerCase()))]
      : [];

    if (!isConfiguredAddress(ktbToken) || !addresses.length) {
      return NextResponse.json([], { headers: { 'Cache-Control': 'no-store' } });
    }

    const results = await chainPublicClient.multicall({
      contracts: addresses.map((owner) => ({
        address: ktbToken as `0x${string}`,
        abi: erc20Abi,
        functionName: 'balanceOf' as const,
        args: [owner as `0x${string}`],
      })),
      allowFailure: true,
    });

    const rows = results
      .map((res, index) => ({
        address: addresses[index],
        balance: res.status === 'success' ? (res.result as bigint) : 0n,
      }))
      .filter((row) => row.balance > 0n)
      .sort((a, b) => (a.balance > b.balance ? -1 : a.balance < b.balance ? 1 : a.address.localeCompare(b.address)))
      .slice(0, 10)
      .map((row, index) => ({
        rank: index + 1,
        address: getAddress(row.address),
        balance: row.balance.toString(),
      }));

    cache = { rows, expiresAt: Date.now() + CACHE_MS };
    return NextResponse.json(rows, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiError(error, 500);
  }
}
