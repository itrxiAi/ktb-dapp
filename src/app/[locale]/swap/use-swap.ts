'use client';

// Swap page chain/backend orchestration — full OTC architecture.
// - Buy:  user transfers real Polygon USDT to the collection wallet; backend
//         prices at the pool reserve ratio and delivers KTB on-chain.
// - Sell: user transfers KTB to the collection wallet; backend prices at the
//         pool reserve ratio minus the sell fee and delivers REAL USDT on-chain.
// Neither direction touches the pool — no slippage, no price impact, no AMM
// approval flow. The pool only carries the displayed price.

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
  NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
  OTC_SELL_FEE_BPS_DEFAULT,
  OTC_SWAP_MAX_USDT,
  OTC_SWAP_MIN_USDT,
  PAIR_USDT_ADDRESS,
  POLYGON_USDT_ADDRESS,
  SWAP_BUY,
  SWAP_SELL,
  ZERO_ADDRESS,
} from '@/constants';
import { generateOperationHash } from '@/utils/operation';
import { useWalletGuard } from '@/utils/use-stake';
import { fetchEnvInfo, fetchSwapOrders, postWithRetry, readableError } from '@/utils/stake-client';

const USDT_DECIMALS = 6;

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
type DeliveryState = 'idle' | 'delivering' | 'confirmed' | 'failed';

function amountInRegex(decimals: number) {
  return new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);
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
  const USDT_ADDRESS = asAddress(envInfo?.usdtAddress, PAIR_USDT_ADDRESS);
  const PAIR_ADDRESS = asAddress(envInfo?.pairAddress, KTB_USDT_PAIR_ADDRESS);
  const REAL_USDT_ADDRESS = asAddress(envInfo?.realUsdtAddress, POLYGON_USDT_ADDRESS);

  const [direction, setDirection] = useState<SwapDirection>('buy');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [trackingPaymentHash, setTrackingPaymentHash] = useState<string | null>(null);
  const [deliveryState, setDeliveryState] = useState<DeliveryState>('idle');
  const [deliveryTxHash, setDeliveryTxHash] = useState<string | null>(null);

  const inputIsUsdt = direction === 'buy';
  // Both directions pay plain transfers to the collection wallet: real USDT in
  // on buys, KTB in on sells.
  const inputToken = inputIsUsdt ? REAL_USDT_ADDRESS : KTB_ADDRESS;
  const inputDecimals = inputIsUsdt ? USDT_DECIMALS : KTB_DECIMALS;
  const outputDecimals = inputIsUsdt ? KTB_DECIMALS : USDT_DECIMALS;
  const inputSymbol = inputIsUsdt ? 'USDT' : 'KTB';
  const outputSymbol = inputIsUsdt ? 'KTB' : 'USDT';

  const sellFeePercent = OTC_SELL_FEE_BPS_DEFAULT / 100;

  const walletReady = Boolean(isConnected && address);
  const ownerAddress = (address || ZERO_ADDRESS) as `0x${string}`;

  // ---- live chain reads -------------------------------------------------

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

  const refetchAll = useCallback(async () => {
    await Promise.all([refetchUsdtBalance(), refetchKtbBalance(), refetchReserves()]);
  }, [refetchUsdtBalance, refetchKtbBalance, refetchReserves]);

  // ---- derived values ---------------------------------------------------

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
  }, [reservesRaw, token0Raw, KTB_ADDRESS, USDT_ADDRESS]);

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

  // Both directions quote at the plain reserve ratio: OTC fills do not move the
  // pool, so there is no constant-product price impact on either side. Sell
  // quotes additionally deduct the sell fee.
  const quoteOutRaw = useMemo(() => {
    if (!reserves || amountInRaw == null || reserves.usdt <= 0n || reserves.ktb <= 0n) return null;
    if (direction === 'buy') {
      const out = (amountInRaw * reserves.ktb) / reserves.usdt;
      return out > 0n ? out : null;
    }
    // sell: input KTB, gross USDT at ratio, then deduct fee — all in 6-decimal terms
    const ktbReserve = reserves.ktb;
    const usdtReserve = reserves.usdt;
    const gross = (amountInRaw * usdtReserve) / ktbReserve;
    const fee = (gross * BigInt(OTC_SELL_FEE_BPS_DEFAULT)) / 10_000n;
    const net = gross - fee;
    return net > 0n ? net : null;
  }, [reserves, amountInRaw, direction]);

  const quoteOutNumber = quoteOutRaw != null ? Number(formatUnits(quoteOutRaw, outputDecimals)) : null;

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

  const inputExceedsBalance =
    amountInRaw != null &&
    inputBalance != null &&
    Number(formatUnits(amountInRaw, inputDecimals)) > inputBalance + 1e-9;

  // ---- delivery tracking --------------------------------------------------

  useEffect(() => {
    if (!address || !trackingPaymentHash) return undefined;
    let cancelled = false;

    const poll = async () => {
      const orders = await fetchSwapOrders(address);
      const order = orders.find((item) => item.payment_tx_hash.toLowerCase() === trackingPaymentHash);
      if (!order || cancelled) return;
      const deliveryStatus = String(order.delivery_status || '').toUpperCase();
      const orderStatus = String(order.status || '').toUpperCase();
      if (order.delivery_tx_hash) setDeliveryTxHash(order.delivery_tx_hash);

      if (deliveryStatus === 'CONFIRMED' || orderStatus === 'COMPLETED') {
        setDeliveryState('confirmed');
        setSuccessMessage(direction === 'buy' ? 'KTB 已發送到您的錢包' : 'USDT 已發送到您的錢包');
        setTrackingPaymentHash(null);
        void refetchAll();
      } else if (
        deliveryStatus === 'FAILED' ||
        deliveryStatus === 'ABORT' ||
        deliveryStatus === 'REFUSED' ||
        orderStatus === 'FAILED'
      ) {
        setDeliveryState('failed');
        setErrorMessage('發貨失敗，請聯繫客服處理');
        setTrackingPaymentHash(null);
      } else {
        setDeliveryState('delivering');
        setSuccessMessage(direction === 'buy' ? '付款已確認，KTB 發貨中…' : '付款已確認，USDT 發貨中…');
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [address, trackingPaymentHash, refetchAll, direction]);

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

      // Both directions are plain transfers to the collection wallet — no
      // approve step, no slippage, no min-output parameter.
      const paymentHash = await writeContractAsync({
        address: inputToken,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [collectionWallet as `0x${string}`, amountIn],
      });
      const paymentReceipt = await waitForTransactionReceipt(config, {
        hash: paymentHash,
        confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
      });
      if (paymentReceipt.status !== 'success') throw new Error('鏈上轉賬失敗，請重試');

      // Buy amounts are 6-decimal USDT (JSON-number safe); sell amounts are
      // 18-decimal KTB and must travel as the raw string end-to-end so the
      // signature and the on-chain exact-match verification both use full precision.
      const signedAmount: number | string = direction === 'buy' ? Number(trimmed) : trimmed;
      const timestamp = Date.now();
      const normalizedTxHash = paymentHash.toLowerCase();
      const message = await generateOperationHash({
        operationType: direction === 'buy' ? SWAP_BUY : SWAP_SELL,
        amount: signedAmount,
        tokenType: inputSymbol,
        walletAddress: userAddress,
        description: normalizedTxHash,
        timestamp,
      });
      const signature = await signMessageAsync({ message });

      const result = await postWithRetry(direction === 'buy' ? '/api/swap/buy' : '/api/swap/sell', {
        address: userAddress,
        txHash: normalizedTxHash,
        amount: signedAmount,
        timestamp,
        signature,
      });
      if (!result.ok) throw new Error(result.error || '提交失敗，請重試');

      setTrackingPaymentHash(normalizedTxHash);
      setDeliveryState('delivering');
      setDeliveryTxHash(null);
      setSuccessMessage(direction === 'buy' ? '付款已確認，KTB 發貨中…' : '付款已確認，USDT 發貨中…');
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
    inputSymbol,
    direction,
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
    rateKtbPerUsdt,
    sellFeePercent,
    inputExceedsBalance,
    amountValid: amountInRaw != null,
    deliveryState,
    deliveryTxHash,
    flipDirection,
    updateAmount,
    fillMax,
    execute,
  };
}
