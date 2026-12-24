'use client';

// Swap page chain/backend orchestration.
// - Buy: backend OTC. The user transfers real Polygon USDT to the collection
//   wallet, the backend prices the payment against the current pool reserve
//   ratio, and the shared hot-wallet pipeline delivers KTB on-chain. OTC fills
//   do not move the pool, so there is no AMM price impact or slippage.
// - Sell: unchanged legacy QuickSwap path. KTB enters the KTB/FakeUSDT pair,
//   the sell tax is deducted, and the Vault dispatches real USDT in the same tx.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useReadContract, useSignMessage, useWriteContract } from 'wagmi';
import { readContract, waitForTransactionReceipt } from '@wagmi/core';
import { formatUnits, parseUnits } from 'viem';
import { polygon } from 'wagmi/chains';
import { config } from '@/config/wagmi';
import { erc20Abi, pairAbi } from '@/lib/abis';
import {
  KTB_DECIMALS,
  KTB_TOKEN_ADDRESS,
  KTB_USDT_PAIR_ADDRESS,
  KTB_VAULT_ADDRESS,
  PAIR_USDT_ADDRESS,
  NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
  OTC_SWAP_MAX_USDT,
  OTC_SWAP_MIN_USDT,
  POLYGON_USDT_ADDRESS,
  QUICKSWAP_V2_ROUTER,
  SWAP_BUY,
  ZERO_ADDRESS,
} from '@/constants';
import { generateOperationHash } from '@/utils/operation';
import { useWalletGuard } from '@/utils/use-stake';
import { fetchEnvInfo, fetchSwapOrders, postWithRetry, readableError } from '@/utils/stake-client';

const USDT_DECIMALS = 6;
const BPS_DENOMINATOR = 10_000n;
const DEFAULT_SELL_TAX_BPS = 600n;
// UniswapV2-style 0.3% LP fee, already included in getAmountsOut and in the
// local constant-product estimate below. This applies only to the sell path.
const FEE_NUMERATOR = 997n;
const FEE_DENOMINATOR = 1000n;
const SLIPPAGE_NUMERATOR = 97n; // sell-only fixed 3% slippage tolerance
const SLIPPAGE_DENOMINATOR = 100n;
const DEADLINE_SECONDS = 20 * 60;

// QuickSwap router entries needed here. `swapExactTokensForTokens` is not part
// of the shared abi, so the swap page keeps its own complete fragment instead
// of touching the shared library.
const swapRouterAbi = [
  {
    type: 'function',
    name: 'getAmountsOut',
    stateMutability: 'view',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'path', type: 'address[]' },
    ],
    outputs: [{ name: 'amounts', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'swapExactTokensForTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amounts', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

const sellTaxAbi = [
  {
    type: 'function',
    name: 'sellTaxBps',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint16' }],
  },
] as const;

const VAULT_ADDRESS = KTB_VAULT_ADDRESS as `0x${string}`;

interface SwapEnvInfo {
  ktbAddress?: string;
  usdtAddress?: string;
  pairAddress?: string;
  realUsdtAddress?: string;
  quickSwapRouter?: string;
}

function asAddress(value: string | undefined, fallback: string): `0x${string}` {
  const candidate = value && /^0x[a-fA-F0-9]{40}$/.test(value) ? value : fallback;
  return candidate as `0x${string}`;
}

export type SwapDirection = 'buy' | 'sell';
type BuyDeliveryState = 'idle' | 'delivering' | 'confirmed' | 'failed';

function amountInRegex(decimals: number) {
  return new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);
}

/** Post-tax input that actually reaches the pair when selling KTB. */
export function effectiveSellInput(amountIn: bigint, sellTaxBps: bigint) {
  const fee = (amountIn * sellTaxBps) / BPS_DENOMINATOR;
  return amountIn - fee;
}

/** UniswapV2 constant-product output including the 0.3% LP fee (sell path). */
export function constantProductOut(amountInEffective: bigint, reserveIn: bigint, reserveOut: bigint) {
  if (amountInEffective <= 0n || reserveIn <= 0n || reserveOut <= 0n) return 0n;
  const withFee = amountInEffective * FEE_NUMERATOR;
  return (withFee * reserveOut) / (reserveIn * FEE_DENOMINATOR + withFee);
}

export function useSwap() {
  const { ensureReady, address, isConnected } = useWalletGuard();
  const { mutateAsync: writeContractAsync } = useWriteContract();
  const { signMessageAsync } = useSignMessage();

  // Chain addresses resolve at runtime from /api/info/env (config table),
  // falling back to the canonical constants until the response arrives.
  const [envInfo, setEnvInfo] = useState<SwapEnvInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/info/env')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json) setEnvInfo(json);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const KTB_ADDRESS = asAddress(envInfo?.ktbAddress, KTB_TOKEN_ADDRESS);
  // Pair-side USDT accounting token. It is used only by the preserved sell path;
  // OTC buys always use REAL_USDT_ADDRESS below.
  const USDT_ADDRESS = asAddress(envInfo?.usdtAddress, PAIR_USDT_ADDRESS);
  const PAIR_ADDRESS = asAddress(envInfo?.pairAddress, KTB_USDT_PAIR_ADDRESS);
  const REAL_USDT_ADDRESS = asAddress(envInfo?.realUsdtAddress, POLYGON_USDT_ADDRESS);
  const ROUTER_ADDRESS = asAddress(envInfo?.quickSwapRouter, QUICKSWAP_V2_ROUTER);

  const [direction, setDirection] = useState<SwapDirection>('buy');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [trackingPaymentHash, setTrackingPaymentHash] = useState<string | null>(null);
  const [buyDeliveryState, setBuyDeliveryState] = useState<BuyDeliveryState>('idle');
  const [buyDeliveryTxHash, setBuyDeliveryTxHash] = useState<string | null>(null);

  const inputIsUsdt = direction === 'buy';
  // Buys are paid in real USDT through backend OTC; sells remain KTB against
  // the pair-side token on the unchanged legacy QuickSwap path.
  const inputToken = inputIsUsdt ? REAL_USDT_ADDRESS : KTB_ADDRESS;
  const inputDecimals = inputIsUsdt ? USDT_DECIMALS : KTB_DECIMALS;
  const outputDecimals = inputIsUsdt ? KTB_DECIMALS : USDT_DECIMALS;
  const inputSymbol = inputIsUsdt ? 'USDT' : 'KTB';
  const outputSymbol = inputIsUsdt ? 'KTB' : 'USDT';

  const walletReady = Boolean(isConnected && address);
  const ownerAddress = (address || ZERO_ADDRESS) as `0x${string}`;

  // ---- live chain reads -------------------------------------------------

  // The user-facing "USDT" balance is the real USDT wallet balance: it is the
  // OTC buy-side input, and on sells the user-facing payout is the Vault's real
  // USDT dispatch. The pair-side token never appears in the UI.
  const { data: usdtBalanceRaw, refetch: refetchUsdtBalance } = useReadContract({
    address: REAL_USDT_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [ownerAddress],
    chainId: polygon.id,
    query: { enabled: walletReady },
  });
  const { data: ktbBalanceRaw, refetch: refetchKtbBalance } = useReadContract({
    address: KTB_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [ownerAddress],
    chainId: polygon.id,
    query: { enabled: walletReady },
  });
  const { data: reservesRaw, refetch: refetchReserves } = useReadContract({
    address: PAIR_ADDRESS,
    abi: pairAbi,
    functionName: 'getReserves',
    chainId: polygon.id,
    query: { refetchInterval: 15_000 },
  });
  const { data: token0Raw } = useReadContract({
    address: PAIR_ADDRESS,
    abi: pairAbi,
    functionName: 'token0',
    chainId: polygon.id,
  });
  const { data: sellTaxRaw } = useReadContract({
    address: KTB_ADDRESS,
    abi: sellTaxAbi,
    functionName: 'sellTaxBps',
    chainId: polygon.id,
    query: { refetchInterval: 60_000 },
  });
  const { data: vaultBalanceRaw, refetch: refetchVaultBalance } = useReadContract({
    address: REAL_USDT_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [VAULT_ADDRESS],
    chainId: polygon.id,
    query: { refetchInterval: 15_000 },
  });

  const refetchAll = useCallback(async () => {
    await Promise.all([
      refetchUsdtBalance(),
      refetchKtbBalance(),
      refetchReserves(),
      refetchVaultBalance(),
    ]);
  }, [refetchUsdtBalance, refetchKtbBalance, refetchReserves, refetchVaultBalance]);

  // ---- derived values ---------------------------------------------------

  const sellTaxBps = typeof sellTaxRaw === 'number' ? BigInt(sellTaxRaw) : DEFAULT_SELL_TAX_BPS;
  const sellTaxPercent = Number(sellTaxBps) / 100;

  const reserves = useMemo(() => {
    if (!reservesRaw || typeof token0Raw !== 'string') return null;
    const [reserve0, reserve1] = reservesRaw as readonly [bigint, bigint, number];
    const token0IsKtb = token0Raw.toLowerCase() === KTB_ADDRESS.toLowerCase();
    const token0IsUsdt = token0Raw.toLowerCase() === USDT_ADDRESS.toLowerCase();
    if (!token0IsKtb && !token0IsUsdt) return null;
    return {
      ktb: token0IsKtb ? reserve0 : reserve1,
      usdt: token0IsKtb ? reserve1 : reserve0,
    };
  }, [reservesRaw, token0Raw]);

  const amountInRaw = useMemo(() => {
    const trimmed = amount.trim();
    if (!amountInRegex(inputDecimals).test(trimmed)) return null;
    try {
      const parsed = parseUnits(trimmed, inputDecimals);
      return parsed > 0n ? parsed : null;
    } catch {
      return null;
    }
  }, [amount, inputDecimals]);

  // Buy OTC quotes use the reserve ratio directly because the fill does not
  // move the pool. Sell quotes keep the original post-tax constant-product AMM
  // calculation including LP fee because those swaps do move the pool.
  const quoteOutRaw = useMemo(() => {
    if (!reserves || amountInRaw == null || reserves.usdt <= 0n || reserves.ktb <= 0n) return null;
    if (direction === 'buy') {
      const out = (amountInRaw * reserves.ktb) / reserves.usdt;
      return out > 0n ? out : null;
    }
    const effectiveIn = effectiveSellInput(amountInRaw, sellTaxBps);
    const out = constantProductOut(effectiveIn, reserves.ktb, reserves.usdt);
    return out > 0n ? out : null;
  }, [reserves, amountInRaw, direction, sellTaxBps]);

  const quoteOutNumber = quoteOutRaw != null ? Number(formatUnits(quoteOutRaw, outputDecimals)) : null;
  const minOutRaw = direction === 'sell' && quoteOutRaw != null ? (quoteOutRaw * SLIPPAGE_NUMERATOR) / SLIPPAGE_DENOMINATOR : null;
  const minOutNumber = minOutRaw != null ? Number(formatUnits(minOutRaw, outputDecimals)) : null;

  // Mid-price rate for display: how many KTB per 1 USDT.
  const rateKtbPerUsdt = useMemo(() => {
    if (!reserves || reserves.usdt <= 0n || reserves.ktb <= 0n) return null;
    const ktb = Number(formatUnits(reserves.ktb, KTB_DECIMALS));
    const usdt = Number(formatUnits(reserves.usdt, USDT_DECIMALS));
    if (!Number.isFinite(ktb) || !Number.isFinite(usdt) || usdt <= 0) return null;
    return ktb / usdt;
  }, [reserves]);

  const usdtBalance = typeof usdtBalanceRaw === 'bigint' ? Number(formatUnits(usdtBalanceRaw, USDT_DECIMALS)) : null;
  const ktbBalance = typeof ktbBalanceRaw === 'bigint' ? Number(formatUnits(ktbBalanceRaw, KTB_DECIMALS)) : null;
  const inputBalance = inputIsUsdt ? usdtBalance : ktbBalance;
  const inputBalanceRaw = inputIsUsdt ? usdtBalanceRaw : ktbBalanceRaw;

  const vaultBalanceRawValue = typeof vaultBalanceRaw === 'bigint' ? vaultBalanceRaw : null;

  // Selling pays out real USDT from the Vault inside the same transaction;
  // an insufficient Vault balance makes the swap revert, so block it upfront.
  const vaultInsufficient =
    direction === 'sell' && quoteOutRaw != null && vaultBalanceRawValue != null && vaultBalanceRawValue < quoteOutRaw;

  const inputExceedsBalance =
    amountInRaw != null &&
    inputBalance != null &&
    Number(formatUnits(amountInRaw, inputDecimals)) > inputBalance + 1e-9;

  // ---- OTC delivery tracking ---------------------------------------------

  useEffect(() => {
    if (!address || !trackingPaymentHash) return undefined;
    let cancelled = false;

    const poll = async () => {
      const orders = await fetchSwapOrders(address);
      const order = orders.find((item) => item.payment_tx_hash.toLowerCase() === trackingPaymentHash);
      if (!order || cancelled) return;
      const deliveryStatus = String(order.delivery_status || '').toUpperCase();
      const orderStatus = String(order.status || '').toUpperCase();
      if (order.delivery_tx_hash) setBuyDeliveryTxHash(order.delivery_tx_hash);

      if (deliveryStatus === 'CONFIRMED' || orderStatus === 'COMPLETED') {
        setBuyDeliveryState('confirmed');
        setSuccessMessage('KTB 已發送到您的錢包');
        setTrackingPaymentHash(null);
        void refetchAll();
      } else if (
        deliveryStatus === 'FAILED' ||
        deliveryStatus === 'ABORT' ||
        deliveryStatus === 'REFUSED' ||
        orderStatus === 'FAILED'
      ) {
        setBuyDeliveryState('failed');
        setErrorMessage('發貨失敗，請聯繫客服處理');
        setTrackingPaymentHash(null);
      } else {
        setBuyDeliveryState('delivering');
        setSuccessMessage('付款已確認，KTB 發貨中…');
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [address, trackingPaymentHash, refetchAll]);

  // ---- actions ----------------------------------------------------------

  const clearMessages = useCallback(() => {
    setErrorMessage('');
    setSuccessMessage('');
  }, []);

  const flipDirection = useCallback(() => {
    clearMessages();
    setDirection((current) => (current === 'buy' ? 'sell' : 'buy'));
  }, [clearMessages]);

  const updateAmount = useCallback(
    (value: string) => {
      clearMessages();
      setAmount(value);
    },
    [clearMessages],
  );

  const fillMax = useCallback(() => {
    if (typeof inputBalanceRaw === 'bigint' && inputBalanceRaw > 0n) {
      clearMessages();
      // formatUnits keeps full precision without float/scientific-notation issues.
      setAmount(formatUnits(inputBalanceRaw, inputDecimals));
    }
  }, [inputBalanceRaw, inputDecimals, clearMessages]);

  const execute = useCallback(async () => {
    clearMessages();

    const trimmed = amount.trim();
    if (!amountInRegex(inputDecimals).test(trimmed) || Number(trimmed) <= 0) {
      setErrorMessage('請輸入有效的兌換數量');
      return;
    }

    setPending(true);
    try {
      const userAddress = await ensureReady();
      const user = userAddress as `0x${string}`;
      const amountIn = parseUnits(trimmed, inputDecimals);
      if (amountIn <= 0n) {
        setErrorMessage('請輸入有效的兌換數量');
        return;
      }

      // Fresh balance check.
      const freshBalance = (await readContract(config, {
        address: inputToken,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [user],
        chainId: polygon.id,
      })) as bigint;
      if (freshBalance < amountIn) {
        setErrorMessage('輸入數量超出錢包餘額');
        return;
      }

      if (direction === 'buy') {
        const numericAmount = Number(trimmed);
        if (numericAmount < OTC_SWAP_MIN_USDT || numericAmount > OTC_SWAP_MAX_USDT) {
          setErrorMessage('單筆買入金額需在 1 到 100000 USDT 之間');
          return;
        }

        const env = await fetchEnvInfo();
        const collectionWallet = env?.collectionWallet;
        if (
          !collectionWallet ||
          !/^0x[a-fA-F0-9]{40}$/.test(collectionWallet) ||
          collectionWallet.toLowerCase() === ZERO_ADDRESS
        ) {
          throw new Error('OTC 收款地址未就緒，請稍後重試');
        }

        // OTC payment is a plain real-USDT transfer. There is no approve step
        // and no slippage/min-output parameter.
        const paymentHash = await writeContractAsync({
          address: REAL_USDT_ADDRESS,
          abi: erc20Abi,
          functionName: 'transfer',
          args: [collectionWallet as `0x${string}`, amountIn],
        });
        const paymentReceipt = await waitForTransactionReceipt(config, {
          hash: paymentHash,
          confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
        });
        if (paymentReceipt.status !== 'success') throw new Error('鏈上轉賬失敗，請重試');

        const timestamp = Date.now();
        const normalizedTxHash = paymentHash.toLowerCase();
        const message = await generateOperationHash({
          operationType: SWAP_BUY,
          amount: numericAmount,
          tokenType: 'USDT',
          walletAddress: userAddress,
          description: normalizedTxHash,
          timestamp,
        });
        const signature = await signMessageAsync({ message });

        const result = await postWithRetry('/api/swap/buy', {
          address: userAddress,
          txHash: normalizedTxHash,
          amount: numericAmount,
          timestamp,
          signature,
        });
        if (!result.ok) throw new Error(result.error || '買入提交失敗，請重試');

        setTrackingPaymentHash(normalizedTxHash);
        setBuyDeliveryState('delivering');
        setBuyDeliveryTxHash(null);
        setSuccessMessage('付款已確認，KTB 發貨中…');
        setAmount('');
        void refetchAll();
        return;
      }

      // ---- preserved sell path -----------------------------------------
      // Approve the QuickSwap router when the current allowance cannot cover amountIn.
      const allowance = (await readContract(config, {
        address: inputToken,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [user, ROUTER_ADDRESS],
        chainId: polygon.id,
      })) as bigint;
      if (allowance < amountIn) {
        const approveHash = await writeContractAsync({
          address: inputToken,
          abi: erc20Abi,
          functionName: 'approve',
          args: [ROUTER_ADDRESS, amountIn],
        });
        const approveReceipt = await waitForTransactionReceipt(config, {
          hash: approveHash,
          confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
        });
        if (approveReceipt.status !== 'success') throw new Error('授權失敗，請重試');
      }

      // Fresh quote from the router. For sells the pair only receives the
      // post-tax amount, so the quote must use the effective input.
      const effectiveIn = effectiveSellInput(amountIn, sellTaxBps);
      if (effectiveIn <= 0n) throw new Error('QuickSwap 報價失敗，請稍後重試');

      const quotePath = [KTB_ADDRESS, USDT_ADDRESS] as `0x${string}`[];
      let expectedOut = 0n;
      try {
        const amounts = (await readContract(config, {
          address: ROUTER_ADDRESS,
          abi: swapRouterAbi,
          functionName: 'getAmountsOut',
          args: [effectiveIn, quotePath],
          chainId: polygon.id,
        })) as bigint[];
        expectedOut = amounts?.[amounts.length - 1] ?? 0n;
      } catch {
        throw new Error('QuickSwap 報價失敗，請稍後重試');
      }
      const amountOutMin = (expectedOut * SLIPPAGE_NUMERATOR) / SLIPPAGE_DENOMINATOR;
      if (expectedOut <= 0n || amountOutMin <= 0n) throw new Error('QuickSwap 報價失敗，請稍後重試');

      // Selling pays real USDT out of the Vault in the same transaction; the
      // swap reverts when the Vault cannot cover the output, so check first.
      const freshVaultBalance = (await readContract(config, {
        address: REAL_USDT_ADDRESS,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [VAULT_ADDRESS],
        chainId: polygon.id,
      })) as bigint;
      if (freshVaultBalance < expectedOut) {
        setErrorMessage('金庫可兌付 USDT 不足，當前無法完成賣出，請減少數量或稍後再試');
        return;
      }

      const deadline = BigInt(Math.floor(Date.now() / 1000) + DEADLINE_SECONDS);
      // Sells go directly to the router with the fee-on-transfer variant because
      // KTB deducts the sell tax when it enters the pair.
      const swapHash = await writeContractAsync({
        address: ROUTER_ADDRESS,
        abi: swapRouterAbi,
        functionName: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
        args: [amountIn, amountOutMin, quotePath, user, deadline],
      });

      const swapReceipt = await waitForTransactionReceipt(config, {
        hash: swapHash,
        confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
      });
      if (swapReceipt.status !== 'success') throw new Error('兌換失敗，請重試');

      setSuccessMessage('兌換成功，您已同時收到等額真 USDT 兌付');
      setAmount('');
      void refetchAll();
    } catch (error) {
      const rawError = error instanceof Error ? error.message : String(error);
      if (/reject|denied|cancel|user disapproved/i.test(rawError)) {
        setErrorMessage('您已取消操作');
      } else if (/insufficient funds/i.test(rawError)) {
        setErrorMessage('錢包餘額不足以支付交易與手續費');
      } else {
        setErrorMessage(readableError(error));
      }
    } finally {
      setPending(false);
    }
  }, [
    amount,
    inputDecimals,
    inputToken,
    direction,
    sellTaxBps,
    ensureReady,
    writeContractAsync,
    signMessageAsync,
    clearMessages,
    refetchAll,
  ]);

  return {
    direction,
    amount,
    pending,
    errorMessage,
    successMessage,
    inputSymbol,
    outputSymbol,
    inputDecimals,
    inputBalance,
    usdtBalance,
    ktbBalance,
    walletReady,
    quoteOutNumber,
    minOutNumber,
    rateKtbPerUsdt,
    sellTaxPercent,
    vaultInsufficient,
    inputExceedsBalance,
    amountValid: amountInRaw != null,
    buyDeliveryState,
    buyDeliveryTxHash,
    flipDirection,
    updateAmount,
    fillMax,
    execute,
  };
}
