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
import { polygon } from 'viem/chains';
import { CHAIN_CONFIRMATIONS, KTB_DECIMALS, NODE_PAYMENT_DEFAULT_CONFIRMATIONS, POLYGON_USDT_DECIMALS, ZERO_ADDRESS } from '@/constants';
import { erc20Abi, pairAbi } from '@/lib/abis';
import { getKtbTokenAddress, getKtbUsdtPairAddress, getQuickSwapRouterAddress, getUsdtTokenAddress } from '@/lib/config';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/chain.ts is server-only');
}

export function getPolygonRpcUrl() {
  // polygon-rpc.com is unreliable (returns 401); drpc's free endpoint serves recent
// historical state. Production must use a dedicated archive-capable RPC anyway.
return process.env.POLYGON_RPC_URL || process.env.NEXT_PUBLIC_POLYGON_RPC_URL || 'https://polygon.drpc.org';
}

export const polygonPublicClient = createPublicClient({
  chain: polygon,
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
  return await polygonPublicClient.getBlockNumber();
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
  const receipt = await polygonPublicClient.getTransactionReceipt({ hash: params.txHash as `0x${string}` });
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

export interface VerifiedSwapBuy {
  txHash: string;
  ktbBought: Decimal;
  usdtSpent: Decimal;
  rawKtbBought: bigint;
  rawUsdtSpent: bigint;
  blockNumber: number;
}

// Verifies a direct QuickSwap USDT->KTB buy: the transaction must call the QuickSwap
// router, transfer USDT from the user into the KTB/USDT pair and transfer KTB from the
// pair back to the user. Only the actual received KTB amount counts (post-tax).
export async function verifyQuickSwapKtbBuy(params: {
  txHash: string;
  userAddress: string;
  requiredConfirmations?: number;
}): Promise<VerifiedSwapBuy> {
  const [routerAddress, pairAddress, ktbAddress, usdtAddress] = await Promise.all([
    getQuickSwapRouterAddress(),
    getKtbUsdtPairAddress(),
    getKtbTokenAddress(),
    getUsdtTokenAddress(),
  ]);
  if (
    !isConfiguredAddress(routerAddress) ||
    !isConfiguredAddress(pairAddress) ||
    !isConfiguredAddress(ktbAddress) ||
    !isConfiguredAddress(usdtAddress)
  ) {
    throw new Error('TURBO_CONFIG_NOT_READY');
  }

  const receipt = await polygonPublicClient.getTransactionReceipt({ hash: params.txHash as `0x${string}` });
  if (!receipt || receipt.status !== 'success') {
    throw new Error('Transaction is missing or failed');
  }

  const latest = await getLatestBlockNumber();
  const confirmations = latest >= receipt.blockNumber ? latest - receipt.blockNumber + BigInt(1) : BigInt(0);
  const required = BigInt(params.requiredConfirmations ?? Number(process.env.NODE_PAYMENT_CONFIRMATIONS || NODE_PAYMENT_DEFAULT_CONFIRMATIONS));
  if (confirmations < required) {
    throw new Error(`Transaction has ${confirmations} confirmations, waiting for ${required}`);
  }

  if (!receipt.to || receipt.to.toLowerCase() !== routerAddress.toLowerCase()) {
    throw new Error('Transaction is not a QuickSwap router call');
  }

  const user = params.userAddress.toLowerCase();
  const pair = pairAddress.toLowerCase();
  const transferEvent = erc20Abi[0];
  let rawKtbBought = BigInt(0);
  let rawUsdtSpent = BigInt(0);

  for (const log of receipt.logs) {
    const logAddress = log.address.toLowerCase();
    if (logAddress !== ktbAddress.toLowerCase() && logAddress !== usdtAddress.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: [transferEvent],
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName !== 'Transfer') continue;
      const args = decoded.args as unknown as { from: Address; to: Address; value: bigint };
      const from = args.from.toLowerCase();
      const to = args.to.toLowerCase();
      if (logAddress === usdtAddress.toLowerCase() && from === user && to === pair) {
        rawUsdtSpent += args.value;
      }
      if (logAddress === ktbAddress.toLowerCase() && from === pair && to === user) {
        rawKtbBought += args.value;
      }
    } catch {
    }
  }

  if (rawKtbBought <= BigInt(0) || rawUsdtSpent <= BigInt(0)) {
    throw new Error('No matching QuickSwap KTB buy found in transaction');
  }

  return {
    txHash: params.txHash,
    ktbBought: new Decimal(formatUnits(rawKtbBought, KTB_DECIMALS)),
    usdtSpent: new Decimal(formatUnits(rawUsdtSpent, POLYGON_USDT_DECIMALS)),
    rawKtbBought,
    rawUsdtSpent,
    blockNumber: Number(receipt.blockNumber),
  };
}

export async function readPairPriceUsdt() {
  const [pairAddress, ktbAddress, usdtAddress] = await Promise.all([
    getKtbUsdtPairAddress(),
    getKtbTokenAddress(),
    getUsdtTokenAddress(),
  ]);
  if (!isConfiguredAddress(pairAddress) || !isConfiguredAddress(ktbAddress)) return null;

  try {
    const [reserves, token0] = await Promise.all([
      polygonPublicClient.readContract({
        address: pairAddress as Address,
        abi: pairAbi,
        functionName: 'getReserves',
      }),
      polygonPublicClient.readContract({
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
    return usdtReserve.div(ktbReserve);
  } catch (error) {
    console.error('Failed to read QuickSwap pair reserves:', error);
    return null;
  }
}

export async function readErc20Balance(tokenAddress: string, owner: string, decimals: number) {
  if (!isConfiguredAddress(tokenAddress) || !isConfiguredAddress(owner)) return new Decimal(0);
  const value = await polygonPublicClient.readContract({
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
    chain: polygon,
    transport: http(getPolygonRpcUrl()),
  });
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'transfer',
    args: [params.to as Address, parseUnits(new Decimal(params.amount).toFixed(), params.decimals)],
  });
  const request = await walletClient.prepareTransactionRequest({
    account,
    chain: polygon,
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
  return await polygonPublicClient.sendRawTransaction({ serializedTransaction });
}

export async function waitForTransaction(hash: string) {
  return await polygonPublicClient.waitForTransactionReceipt({ hash: hash as `0x${string}` });
}

export type ChainLog = Log<bigint, number, false>;
