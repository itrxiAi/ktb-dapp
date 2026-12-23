'use client';

// Shared hooks for the stake / longterm stake pages: data loading, on-chain KTB
// balance, the stake submit flow (transfer + signature + backend submit) and the
// redeem flow. Mirrors the node page pattern.

import { useCallback, useEffect, useState } from 'react';
import { useAppKit, useAppKitAccount } from '@reown/appkit/react';
import { useChainId, useReadContract, useSignMessage, useSwitchChain, useWriteContract } from 'wagmi';
import { waitForTransactionReceipt } from '@wagmi/core';
import { formatUnits, isAddress, parseUnits } from 'viem';
import { polygon } from 'wagmi/chains';
import { config } from '@/config/wagmi';
import { erc20Abi } from '@/lib/abis';
import { KTB_DECIMALS, NODE_PAYMENT_DEFAULT_CONFIRMATIONS, STAKE_REDEEM, STAKE_SUBMIT, ZERO_ADDRESS } from '@/constants';
import { generateOperationHash } from '@/utils/operation';
import {
  checkUserInitialized,
  fetchStakeInfo,
  fetchUserStake,
  postWithRetry,
  readableError,
  toNum,
  type StakeInfo,
  type StakeOrderEnriched,
  type UserStakeData,
} from '@/utils/stake-client';

export function useStakeData() {
  const { address, isConnected } = useAppKitAccount();
  const [info, setInfo] = useState<StakeInfo | null>(null);
  const [userStake, setUserStake] = useState<UserStakeData | null>(null);
  const [loading, setLoading] = useState(true);

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      const [infoResult, userResult] = await Promise.all([
        fetchStakeInfo(),
        address ? fetchUserStake(address) : Promise.resolve(null),
      ]);
      setInfo(infoResult);
      setUserStake(userResult);
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const ktbTokenAddress = info?.ktbTokenAddress && isAddress(info.ktbTokenAddress) ? info.ktbTokenAddress : null;
  const balanceEnabled = Boolean(
    isConnected && address && ktbTokenAddress && ktbTokenAddress.toLowerCase() !== ZERO_ADDRESS,
  );
  const { data: balanceRaw, refetch: refetchBalance } = useReadContract({
    address: (ktbTokenAddress || ZERO_ADDRESS) as `0x${string}`,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [(address || ZERO_ADDRESS) as `0x${string}`],
    chainId: polygon.id,
    query: { enabled: balanceEnabled },
  });

  const ktbBalance =
    balanceEnabled && typeof balanceRaw === 'bigint' ? Number(formatUnits(balanceRaw, KTB_DECIMALS)) : null;

  const refreshAll = useCallback(async () => {
    await Promise.all([refetch(), refetchBalance()]);
  }, [refetch, refetchBalance]);

  return { info, userStake, loading, ktbBalance, ktbBalanceReady: balanceEnabled, refetch: refreshAll };
}

/**
 * Wallet guard shared by stake/turbine flows: opens the connect modal when needed,
 * verifies the backend user exists and switches to Polygon. Returns the user address.
 */
export function useWalletGuard() {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const chainId = useChainId();
  const { mutateAsync: switchChainAsync } = useSwitchChain();

  const ensureReady = useCallback(async (): Promise<string> => {
    if (!isConnected || !address) {
      void open();
      throw new Error('請先連接錢包，連接後請重試');
    }
    const initialized = await checkUserInitialized(address);
    if (!initialized) {
      throw new Error('請先完成錢包登錄後再操作');
    }
    if (chainId !== polygon.id) {
      try {
        await switchChainAsync({ chainId: polygon.id });
      } catch {
        throw new Error('請切換到 Polygon 網絡後重試');
      }
    }
    return address;
  }, [isConnected, address, chainId, open, switchChainAsync]);

  return { ensureReady, address, isConnected };
}

export function useStakeActions(onChanged: () => void) {
  const { ensureReady } = useWalletGuard();
  const { mutateAsync: writeContractAsync } = useWriteContract();
  const { signMessageAsync } = useSignMessage();

  const [pending, setPending] = useState(false);
  const [redeemingId, setRedeemingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const clearMessages = useCallback(() => {
    setErrorMessage('');
    setSuccessMessage('');
  }, []);

  const submitStake = useCallback(
    async (params: {
      stakeType: 'FLEXIBLE' | 'FIXED_180' | 'FIXED_360';
      amount: string;
      collectionWallet: string | null | undefined;
      ktbTokenAddress: string | null | undefined;
      ktbBalance: number | null;
    }): Promise<boolean> => {
      clearMessages();
      const trimmed = params.amount.trim();
      if (!/^\d+(\.\d{1,6})?$/.test(trimmed) || Number(trimmed) <= 0) {
        setErrorMessage('請輸入有效的質押數量（最多6位小數）');
        return false;
      }
      if (params.ktbBalance != null && Number(trimmed) > params.ktbBalance) {
        setErrorMessage('KTB 餘額不足');
        return false;
      }

      setPending(true);
      try {
        const userAddress = await ensureReady();

        const { collectionWallet, ktbTokenAddress } = params;
        if (
          !collectionWallet ||
          !isAddress(collectionWallet) ||
          collectionWallet.toLowerCase() === ZERO_ADDRESS ||
          !ktbTokenAddress ||
          !isAddress(ktbTokenAddress) ||
          ktbTokenAddress.toLowerCase() === ZERO_ADDRESS
        ) {
          throw new Error('質押配置未就緒，請稍後重試');
        }

        const txHash = await writeContractAsync({
          address: ktbTokenAddress as `0x${string}`,
          abi: erc20Abi,
          functionName: 'transfer',
          args: [collectionWallet as `0x${string}`, parseUnits(trimmed, KTB_DECIMALS)],
        });

        const receipt = await waitForTransactionReceipt(config, {
          hash: txHash,
          confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
        });
        if (receipt.status !== 'success') throw new Error('鏈上轉賬失敗，請重試');

        const timestamp = Date.now();
        const normalizedTxHash = txHash.toLowerCase();
        const message = await generateOperationHash({
          operationType: STAKE_SUBMIT,
          amount: Number(trimmed),
          tokenType: 'KTB',
          walletAddress: userAddress,
          description: `${normalizedTxHash}|${params.stakeType}`,
          timestamp,
        });
        const signature = await signMessageAsync({ message });

        const result = await postWithRetry('/api/user/stake/submit', {
          address: userAddress,
          txHash: normalizedTxHash,
          stakeType: params.stakeType,
          amount: Number(trimmed),
          timestamp,
          signature,
        });
        if (!result.ok) throw new Error(result.error || '質押提交失敗，請重試');

        setSuccessMessage('質押成功！');
        void onChanged();
        return true;
      } catch (error) {
        // readableError() fixed strings come from stake-client.ts as source keys;
        // the render layer maps known ones and passes unknown backend error codes through.
        setErrorMessage(readableError(error));
        return false;
      } finally {
        setPending(false);
      }
    },
    [clearMessages, ensureReady, writeContractAsync, signMessageAsync, onChanged],
  );

  const redeemOrder = useCallback(
    async (order: StakeOrderEnriched): Promise<boolean> => {
      clearMessages();
      // Send the exact decimal string as the payload amount so the backend's Decimal
      // comparison never exceeds the true redeemable (Number() rounding could round up).
      // The signature hash uses Number(amount) on both sides, so it still matches.
      const amountString = String(order.redeemablePrincipal);
      const amount = toNum(order.redeemablePrincipal);
      if (!order.canRedeem || !(amount > 0)) {
        setErrorMessage('當前無可贖回本金');
        return false;
      }

      setRedeemingId(order.id);
      try {
        const userAddress = await ensureReady();

        const timestamp = Date.now();
        const message = await generateOperationHash({
          operationType: STAKE_REDEEM,
          amount,
          tokenType: 'KTB',
          walletAddress: userAddress,
          description: String(order.id),
          timestamp,
        });
        const signature = await signMessageAsync({ message });

        const result = await postWithRetry('/api/user/stake/redeem', {
          address: userAddress,
          orderId: order.id,
          amount: amountString,
          timestamp,
          signature,
        });
        if (!result.ok) throw new Error(result.error || '贖回失敗，請重試');

        setSuccessMessage('贖回成功，本金已計入賬戶餘額');
        void onChanged();
        return true;
      } catch (error) {
        setErrorMessage(readableError(error));
        return false;
      } finally {
        setRedeemingId(null);
      }
    },
    [clearMessages, ensureReady, signMessageAsync, onChanged],
  );

  return {
    pending,
    redeemingId,
    errorMessage,
    successMessage,
    clearMessages,
    submitStake,
    redeemOrder,
  };
}
