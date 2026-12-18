"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useSignMessage, useWriteContract } from "wagmi";
import { readContract, waitForTransactionReceipt } from "@wagmi/core";
import { isAddress, parseUnits } from "viem";
import { polygon } from "wagmi/chains";
import { config } from "@/config/wagmi";
import { erc20Abi, quickSwapRouterAbi } from "@/lib/abis";
import { NODE_PAYMENT_DEFAULT_CONFIRMATIONS, POLYGON_USDT_DECIMALS, TURBO_CLAIM, ZERO_ADDRESS } from "@/constants";
import { generateOperationHash } from "@/utils/operation";
import { useWalletGuard } from "@/utils/use-stake";
import {
  fetchEnvInfo,
  fetchTokenPrice,
  fetchTurboClaims,
  fetchUserStake,
  floorToDecimals,
  formatTime,
  formatToken,
  postWithRetry,
  readableError,
  toNum,
  type EnvInfo,
  type TurboClaimRecord,
  type UserStakeData,
} from "@/utils/stake-client";

const pageStyle: CSSProperties = {
  background: "#08064d url('/static/team/0.webp') center top / cover no-repeat",
  fontFamily: "PingFang SC, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const panelStyle: CSSProperties = {
  border: "1px solid rgba(235, 208, 255, 0.95)",
  background:
    "linear-gradient(145deg, rgba(23, 15, 104, 0.9), rgba(5, 10, 73, 0.96))",
  boxShadow:
    "inset 0 0 9px rgba(163, 33, 255, 0.55), 0 0 6px rgba(160, 43, 255, 0.35)",
};

const insetBoxStyle: CSSProperties = {
  border: "1px solid rgba(158, 118, 255, 0.8)",
  background: "rgba(7, 14, 75, 0.75)",
  boxShadow: "inset 0 0 6px rgba(100, 54, 220, 0.25)",
};

const actionButtonStyle: CSSProperties = {
  background: "linear-gradient(90deg, #6253d9, #a326ff)",
};

const rules = [
  "渦輪收益需通過 QuickSwap 買入等量 KTB 才能領取",
  "QuickSwap 買入後提交交易即可領取可領收益",
  "實際領取數量以交易實際買入量與可領收益較小者為準",
  "領取的收益計入賬戶 KTB 餘額，可提現或再次質押",
];

function HeadingIcon({ src, alt }: { src: string; alt: string }) {
  return (
    <span className="relative block h-[17px] w-[17px] shrink-0">
      <Image src={src} alt={alt} fill sizes="17px" className="object-contain" />
    </span>
  );
}

function SectionHeading({
  icon,
  title,
  children,
  onHelp,
  className = "",
}: {
  icon: string;
  title: string;
  children?: ReactNode;
  onHelp?: () => void;
  className?: string;
}) {
  return (
    <div className={`mb-[11px] flex items-center justify-between gap-2 ${className}`}>
      <div className="flex min-w-0 items-center justify-start gap-[6px] text-[16px] font-semibold text-white">
        <HeadingIcon src={icon} alt="" />
        <span className="whitespace-nowrap">{title}</span>
        {onHelp ? (
          <button
            type="button"
            aria-label="渦輪規則說明"
            onClick={onHelp}
            className="flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full border border-[#c8c4e7] text-[10px] font-normal leading-none text-[#c8c4e7]"
          >
            ?
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[10000] box-border px-[15px] pb-5 pt-[178px]"
      style={{ background: "rgba(0, 0, 18, 0.72)" }}
      onClick={onClose}
      role="presentation"
    >
      <div
        className="mx-auto max-h-[calc(100vh-198px)] w-full max-w-[430px] overflow-y-auto rounded-[18px] px-[15px] pb-[26px] pt-[15px]"
        style={{ background: "#1a1c56", boxShadow: "0 9px 27px rgba(17, 4, 70, 0.35)" }}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="渦輪規則說明"
      >
        <div className="relative flex min-h-[33px] items-center justify-center">
          <h2 className="text-center text-[14px] font-semibold leading-[1.4] text-white">渦輪規則說明</h2>
          <button
            type="button"
            aria-label="關閉"
            onClick={onClose}
            className="absolute right-0 top-[-3px] h-7 w-7 rounded-full bg-[#787b9f]"
          >
            <span className="absolute left-[6.5px] top-[13px] h-0.5 w-[15px] rotate-45 rounded-sm bg-[#171953]" />
            <span className="absolute left-[6.5px] top-[13px] h-0.5 w-[15px] -rotate-45 rounded-sm bg-[#171953]" />
          </button>
        </div>

        <div className="mt-[15px]">
          {rules.map((rule) => (
            <div key={rule} className="mt-4 flex items-start gap-[7px] first:mt-0">
              <span className="mt-[3.5px] flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-full bg-[#59e866] text-[8.5px] font-extrabold leading-[11px] text-[#171953]">
                ✓
              </span>
              <p className="flex-1 text-[11px] leading-[1.55] text-[#aeb5d0]">{rule}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function isConfiguredAddress(value: string | null | undefined): value is string {
  return Boolean(value && isAddress(value) && value!.toLowerCase() !== ZERO_ADDRESS);
}

export default function TurbinePage() {
  const [amount, setAmount] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [userStake, setUserStake] = useState<UserStakeData | null>(null);
  const [env, setEnv] = useState<EnvInfo | null>(null);
  const [tokenPrice, setTokenPrice] = useState<number | null>(null);
  const [claims, setClaims] = useState<TurboClaimRecord[]>([]);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const { ensureReady, address } = useWalletGuard();
  const { mutateAsync: writeContractAsync } = useWriteContract();
  const { signMessageAsync } = useSignMessage();

  const refetch = useCallback(async () => {
    const [envResult, priceResult, userResult, claimsResult] = await Promise.all([
      fetchEnvInfo(),
      fetchTokenPrice(),
      address ? fetchUserStake(address) : Promise.resolve(null),
      address ? fetchTurboClaims(address) : Promise.resolve([]),
    ]);
    setEnv(envResult);
    setTokenPrice(priceResult);
    setUserStake(userResult);
    setClaims(claimsResult);
  }, [address]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const totalUnclaimed = toNum(userStake?.summary?.totalUnclaimed);
  const totalClaimed = toNum(userStake?.summary?.totalClaimed);

  const parsedAmount = Number(amount);
  const amountValid = amount.trim() !== "" && Number.isFinite(parsedAmount) && parsedAmount > 0;
  // 估算所需 USDT（含 2% 緩衝，實際以鏈上成交為準）
  const estimatedUsdt = amountValid && tokenPrice ? parsedAmount * tokenPrice * 1.02 : null;

  const handleMax = () => {
    if (totalUnclaimed > 0) setAmount(String(floorToDecimals(totalUnclaimed, 6)));
  };

  const handleClaim = async () => {
    setErrorMessage("");
    setSuccessMessage("");

    const trimmed = amount.trim();
    if (!/^\d+(\.\d{1,6})?$/.test(trimmed) || Number(trimmed) <= 0) {
      setErrorMessage("請輸入有效的領取數量（最多6位小數）");
      return;
    }
    if (!(totalUnclaimed > 0)) {
      setErrorMessage("當前無可領取收益");
      return;
    }
    if (Number(trimmed) > totalUnclaimed + 1e-8) {
      setErrorMessage("領取數量超出當前可領取收益");
      return;
    }
    if (!tokenPrice) {
      setErrorMessage("代幣價格未就緒，請稍後重試");
      return;
    }

    setPending(true);
    try {
      const userAddress = await ensureReady();

      const router = env?.quickSwapRouterAddress || env?.quickSwapRouter;
      const usdt = env?.usdtAddress;
      const ktb = env?.ktbAddress || env?.tokenAddress;
      if (!isConfiguredAddress(router) || !isConfiguredAddress(usdt) || !isConfiguredAddress(ktb)) {
        throw new Error("渦輪配置未就緒，請稍後重試");
      }

      const amountIn = parseUnits((Number(trimmed) * tokenPrice * 1.02).toFixed(POLYGON_USDT_DECIMALS), POLYGON_USDT_DECIMALS);
      if (amountIn <= BigInt(0)) throw new Error("領取數量過小，請增大數量後重試");

      const usdtBalance = (await readContract(config, {
        address: usdt as `0x${string}`,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [userAddress as `0x${string}`],
        chainId: polygon.id,
      })) as bigint;
      if (usdtBalance < amountIn) throw new Error("USDT 餘額不足，無法完成 QuickSwap 買入");

      // 1) USDT 授權不足則先 approve
      const allowance = (await readContract(config, {
        address: usdt as `0x${string}`,
        abi: erc20Abi,
        functionName: "allowance",
        args: [userAddress as `0x${string}`, router as `0x${string}`],
        chainId: polygon.id,
      })) as bigint;

      if (allowance < amountIn) {
        const approveHash = await writeContractAsync({
          address: usdt as `0x${string}`,
          abi: erc20Abi,
          functionName: "approve",
          args: [router as `0x${string}`, amountIn],
        });
        const approveReceipt = await waitForTransactionReceipt(config, {
          hash: approveHash,
          confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
        });
        if (approveReceipt.status !== "success") throw new Error("USDT 授權失敗，請重試");
      }

      // 2) 預估輸出並設置 98% 最小輸出
      let amountOutMin = BigInt(0);
      try {
        const amounts = (await readContract(config, {
          address: router as `0x${string}`,
          abi: quickSwapRouterAbi,
          functionName: "getAmountsOut",
          args: [amountIn, [usdt as `0x${string}`, ktb as `0x${string}`]],
          chainId: polygon.id,
        })) as bigint[];
        const expectedOut = amounts?.[amounts.length - 1] ?? BigInt(0);
        amountOutMin = (expectedOut * BigInt(98)) / BigInt(100);
      } catch {
        throw new Error("QuickSwap 報價失敗，請稍後重試");
      }
      if (amountOutMin <= BigInt(0)) throw new Error("QuickSwap 報價異常，請稍後重試");

      // 3) QuickSwap 買入 KTB
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
      const swapHash = await writeContractAsync({
        address: router as `0x${string}`,
        abi: quickSwapRouterAbi,
        functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
        args: [amountIn, amountOutMin, [usdt as `0x${string}`, ktb as `0x${string}`], userAddress as `0x${string}`, deadline],
      });

      const swapReceipt = await waitForTransactionReceipt(config, {
        hash: swapHash,
        confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
      });
      if (swapReceipt.status !== "success") throw new Error("鏈上買入失敗，請重試");

      // 4) 簽名並提交領取
      const timestamp = Date.now();
      const normalizedTxHash = swapHash.toLowerCase();
      const message = await generateOperationHash({
        operationType: TURBO_CLAIM,
        amount: Number(trimmed),
        tokenType: "KTB",
        walletAddress: userAddress,
        description: normalizedTxHash,
        timestamp,
      });
      const signature = await signMessageAsync({ message });

      const result = await postWithRetry("/api/turbo/claim", {
        address: userAddress,
        txHash: normalizedTxHash,
        maxAmount: Number(trimmed),
        timestamp,
        signature,
      });
      if (!result.ok) throw new Error(result.error || "領取提交失敗，請重試");

      const actual = toNum((result.data as { actualClaim?: unknown } | undefined)?.actualClaim);
      setSuccessMessage(actual > 0 ? `領取成功！實際領取 ${formatToken(actual, 4)} KTB` : "領取成功！");
      setAmount("");
      void refetch();
    } catch (error) {
      setErrorMessage(readableError(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen pb-[15px] text-white" style={pageStyle}>
      <div className="mx-auto w-full max-w-[430px] px-[15px]">
        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/turbine/1.webp" title="渦輪收益概覽" onHelp={() => setRulesOpen(true)}>
            <div className="box-border flex h-6 min-w-[50px] shrink-0 items-center justify-center gap-1 rounded-[15px] px-2 text-[12px] text-[#bd6bff]" style={{ background: "rgba(99, 48, 166, 0.42)" }}>
              實時
            </div>
          </SectionHeading>

          <div className="grid grid-cols-2 gap-[9px]">
            <div className="box-border min-h-[68px] rounded-lg px-3 py-[10px]" style={insetBoxStyle}>
              <div className="text-[12px] text-[#b8bfd5]">可領取渦輪收益</div>
              <div className="mt-[10px] whitespace-nowrap text-[17px] text-[#18e9ed]">
                {formatToken(totalUnclaimed, 4)} <span className="text-[12px] text-[#aeb5cc]">KTB</span>
              </div>
            </div>
            <div className="box-border min-h-[68px] rounded-lg px-3 py-[10px]" style={insetBoxStyle}>
              <div className="text-[12px] text-[#b8bfd5]">已領取渦輪收益</div>
              <div className="mt-[10px] whitespace-nowrap text-[17px] text-[#ffe600]">
                {formatToken(totalClaimed, 4)} <span className="text-[12px] text-[#aeb5cc]">KTB</span>
              </div>
            </div>
          </div>

          <div className="mt-[10px] box-border rounded-lg px-3 pb-[13px] pt-[11px]" style={insetBoxStyle}>
            <div className="text-[12px] text-[#b8bfd5]">領取方式</div>
            <div className="mt-[9px] text-[11.5px] leading-[1.6] text-[#aeb5cc]">
              QuickSwap 買入後提交交易即可領取可領收益，買入與領取一次完成。
            </div>
          </div>
        </section>

        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/turbine/3.webp" title="渦輪領取" />

          <div className="box-border rounded-lg px-[10px] pb-[10px] pt-[11px]" style={insetBoxStyle}>
            <div className="mb-[9px] flex items-center justify-between gap-2 text-[13px] text-[#b8bfd5]">
              <span>領取數量</span>
              <span className="text-[#bd5cff]">可提額度：{formatToken(totalUnclaimed, 4)} KTB</span>
            </div>
            <div className="flex h-9 items-center rounded-md border-[0.5px] border-[rgba(150,134,255,0.8)] pl-[9px] pr-[3px]">
              <input
                aria-label="領取數量"
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(event) => {
                  setErrorMessage("");
                  setAmount(event.target.value);
                }}
                className="min-w-0 flex-1 border-none bg-transparent text-[16px] text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={handleMax}
                className="rounded-[5px] bg-[#b64dff] px-[13px] py-[7px] text-[13px] text-white"
              >
                MAX
              </button>
            </div>
          </div>

          <div className="mt-[10px] box-border rounded-lg px-[10px] py-2" style={insetBoxStyle}>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>領取條件</span>
              <span className="max-w-[55%] text-right text-white">QuickSwap 買進等量 KTB</span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>預估所需 USDT（含 2% 緩衝）</span>
              <span className="max-w-[55%] text-right text-white">
                {estimatedUsdt != null ? `${estimatedUsdt.toFixed(4)} USDT` : "--"}
              </span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>實際領取數量</span>
              <span className="max-w-[55%] text-right text-white">以交易實際買入量為準</span>
            </div>
          </div>

          {errorMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#ff6b81]">{errorMessage}</div>
          ) : null}
          {successMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#59e866]">{successMessage}</div>
          ) : null}

          <div className="mt-[11px] flex items-center gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={handleClaim}
              className={`box-border flex min-h-8 flex-1 items-center justify-center rounded-[20px] px-[6px] py-[5px] text-center text-[14px] font-semibold text-white ${pending ? "opacity-[0.45]" : ""}`}
              style={actionButtonStyle}
            >
              {pending ? "處理中…" : "買進並領取"}
            </button>
          </div>
        </section>

        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/turbine/4.webp" title="渦輪記錄" className="mb-[10px]">
            <div className="text-[12px] text-white">最近 {claims.length} 條</div>
          </SectionHeading>
          {claims.length === 0 ? (
            <div className="py-[15px] text-center text-[12px] text-[#aeb5cc]">暫無記錄</div>
          ) : (
            <div className="flex flex-col gap-[8px]">
              {claims.slice(0, 5).map((claim) => (
                <div key={claim.id} className="box-border rounded-lg px-[10px] py-[8px]" style={insetBoxStyle}>
                  <div className="flex items-center justify-between gap-[10px] text-[12px]">
                    <span className="text-[#b8bfd5]">{formatTime(claim.created_at)}</span>
                    <span className="text-[#18e9ed]">+{formatToken(claim.amount, 4)} KTB</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
