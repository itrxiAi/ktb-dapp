import Decimal from 'decimal.js';
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  formatUnits,
  http,
  keccak256,
  parseUnits,
  type Address,
  type Log,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ACTIVE_CHAIN, getActiveChainRpcUrl } from '@/lib/active-chain';
import { CHAIN_CONFIRMATIONS, KTB_DECIMALS, NODE_PAYMENT_DEFAULT_CONFIRMATIONS, POLYGON_USDT_DECIMALS, ZERO_ADDRESS } from '@/constants';
import { erc20Abi, pairAbi } from '@/lib/abis';
import { getKtbTokenAddress, getKtbUsdtPairAddress, getUsdtTokenAddress } from '@/lib/config';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/chain.ts is server-only');
}

export function getPolygonRpcUrl() {
  return getActiveChainRpcUrl() || process.env.POLYGON_RPC_URL || process.env.NEXT_PUBLIC_POLYGON_RPC_URL || ACTIVE_CHAIN.rpcUrls.default.http[0];
}

export const chainPublicClient = createPublicClient({
  chain: ACTIVE_CHAIN,
  transport: http(getPolygonRpcUrl()),
});

export function isConfiguredAddress(address?: string | null): address is string {
  return !!address && /^0x[a-fA-F0-9]{40}$/.test(address) && address.toLowerCase() !== ZERO_ADDRESS;
}

export function normalizeChainData<T>(value: T): T {
  if (typeof value === 'bigint') return value.toString() as T;
  if (Array.isArray(value)) return value.map((item) => normalizeChainData(item)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalizeChainData(item)])
    ) as T;
  }
  return value;
}

export async function getLatestBlockNumber() {
  return await chainPublicClient.getBlockNumber();
}

export function getConfirmedBlockNumber(latest: bigint, confirmations = CHAIN_CONFIRMATIONS) {
  return latest > BigInt(confirmations) ? latest - BigInt(confirmations) : BigInt(0);
}

export interface VerifiedTransfer {
  txHash: string;
  from: string;
  to: string;
  amount: Decimal;
  rawAmount: bigint;
  logIndex: number;
  blockNumber: number;
}

export async function verifyErc20Transfer(params: {
  txHash: string;
  tokenAddress: string;
  expectedFrom: string;
  expectedTo: string;
  expectedAmount: string | number | Decimal;
  decimals?: number;
  requiredConfirmations?: number;
}): Promise<VerifiedTransfer> {
  const decimals = params.decimals ?? POLYGON_USDT_DECIMALS;
  const receipt = await chainPublicClient.getTransactionReceipt({ hash: params.txHash as `0x${string}` });
  if (!receipt || receipt.status !== 'success') {
    throw new Error('Transaction is missing or failed');
  }

  const latest = await getLatestBlockNumber();
  const confirmations = latest >= receipt.blockNumber ? latest - receipt.blockNumber + BigInt(1) : BigInt(0);
  const required = BigInt(params.requiredConfirmations ?? Number(process.env.NODE_PAYMENT_CONFIRMATIONS || NODE_PAYMENT_DEFAULT_CONFIRMATIONS));
  if (confirmations < required) {
    throw new Error(`Transaction has ${confirmations} confirmations, waiting for ${required}`);
  }

  const expectedRaw = parseUnits(new Decimal(params.expectedAmount).toFixed(), decimals);
  const tokenAddress = params.tokenAddress.toLowerCase();
  const transferEvent = erc20Abi[0];

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== tokenAddress) continue;
    try {
      const decoded = decodeEventLog({
        abi: [transferEvent],
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName !== 'Transfer') continue;
      const args = decoded.args as unknown as { from: Address; to: Address; value: bigint };
      if (
        args.from.toLowerCase() === params.expectedFrom.toLowerCase() &&
        args.to.toLowerCase() === params.expectedTo.toLowerCase() &&
        args.value === expectedRaw
      ) {
        return {
          txHash: params.txHash,
          from: args.from.toLowerCase(),
          to: args.to.toLowerCase(),
          amount: new Decimal(formatUnits(args.value, decimals)),
          rawAmount: args.value,
          logIndex: log.logIndex,
          blockNumber: Number(receipt.blockNumber),
        };
      }
    } catch {
    }
  }

  throw new Error('No matching ERC20 transfer found in transaction');
}

export async function readPairReserves() {
  const [pairAddress, ktbAddress, usdtAddress] = await Promise.all([
    getKtbUsdtPairAddress(),
    getKtbTokenAddress(),
    getUsdtTokenAddress(),
  ]);
  if (!isConfiguredAddress(pairAddress) || !isConfiguredAddress(ktbAddress)) return null;

  try {
    const [reserves, token0] = await Promise.all([
      chainPublicClient.readContract({
        address: pairAddress as Address,
        abi: pairAbi,
        functionName: 'getReserves',
      }),
      chainPublicClient.readContract({
        address: pairAddress as Address,
        abi: pairAbi,
        functionName: 'token0',
      }),
    ]);

    const reserve0 = new Decimal(reserves[0].toString());
    const reserve1 = new Decimal(reserves[1].toString());
    const token0IsKtb = token0.toLowerCase() === ktbAddress.toLowerCase();
    const token0IsUsdt = token0.toLowerCase() === usdtAddress.toLowerCase();
    if (!token0IsKtb && !token0IsUsdt) return null;

    const ktbReserveRaw = token0IsKtb ? reserve0 : reserve1;
    const usdtReserveRaw = token0IsKtb ? reserve1 : reserve0;
    if (ktbReserveRaw.lte(0)) return null;

    const ktbReserve = ktbReserveRaw.div(new Decimal(10).pow(KTB_DECIMALS));
    const usdtReserve = usdtReserveRaw.div(new Decimal(10).pow(POLYGON_USDT_DECIMALS));
    return { ktbReserve, usdtReserve };
  } catch (error) {
    console.error('Failed to read QuickSwap pair reserves:', error);
    return null;
  }
}

export async function readPairPriceUsdt() {
  const reserves = await readPairReserves();
  if (!reserves || reserves.ktbReserve.lte(0)) return null;
  return reserves.usdtReserve.div(reserves.ktbReserve);
}

export async function readErc20Balance(tokenAddress: string, owner: string, decimals: number) {
  if (!isConfiguredAddress(tokenAddress) || !isConfiguredAddress(owner)) return new Decimal(0);
  const value = await chainPublicClient.readContract({
    address: tokenAddress as Address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [owner as Address],
  });
  return new Decimal(formatUnits(value, decimals));
}

export async function prepareSignedErc20Transfer(params: {
  privateKey: string;
  tokenAddress: string;
  to: string;
  amount: string | number | Decimal;
  decimals: number;
  nonce?: number;
}) {
  const account = privateKeyToAccount(params.privateKey as `0x${string}`);
  const walletClient = createWalletClient({
    account,
    chain: ACTIVE_CHAIN,
    transport: http(getPolygonRpcUrl()),
  });
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'transfer',
    args: [params.to as Address, parseUnits(new Decimal(params.amount).toFixed(), params.decimals)],
  });
  const request = await walletClient.prepareTransactionRequest({
    account,
    chain: ACTIVE_CHAIN,
    to: params.tokenAddress as Address,
    data,
    value: BigInt(0),
    ...(typeof params.nonce === 'number' ? { nonce: params.nonce } : {}),
  });
  const serializedTransaction = await walletClient.signTransaction(request);
  return {
    serializedTransaction,
    hash: keccak256(serializedTransaction),
    nonce: Number(request.nonce),
    from: account.address.toLowerCase(),
  };
}

export async function broadcastSignedTransaction(serializedTransaction: `0x${string}`) {
  return await chainPublicClient.sendRawTransaction({ serializedTransaction });
}

export async function waitForTransaction(hash: string) {
  return await chainPublicClient.waitForTransactionReceipt({ hash: hash as `0x${string}` });
}

export type ChainLog = Log<bigint, number, false>;
