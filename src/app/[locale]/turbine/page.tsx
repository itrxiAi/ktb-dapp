"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useSignMessage } from "wagmi";
import { TURBO_CLAIM } from "@/constants";
import { generateOperationHash } from "@/utils/operation";
import { useUiText } from "@/utils/use-ui-text";
import { useWalletGuard } from "@/utils/use-stake";
import {
  fetchTurboClaims,
  fetchTurboQuota,
  fetchUserStake,
  floorToDecimals,
  formatTime,
  formatToken,
  postWithRetry,
  readableError,
  toNum,
  type TurboClaimRecord,
  type TurboQuota,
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
  const tt = useUiText();

  return (
    <div className={`mb-[11px] flex items-center justify-between gap-2 ${className}`}>
      <div className="flex min-w-0 items-center justify-start gap-[6px] text-[16px] font-semibold text-white">
        <HeadingIcon src={icon} alt="" />
        <span className="whitespace-nowrap">{title}</span>
        {onHelp ? (
          <button
            type="button"
            aria-label={tt("渦輪規則說明")}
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
  const tt = useUiText();

  if (!open) return null;

  const rules = [
    tt("渦輪收益需通過 OTC 買入 KTB 才能領取"),
    tt("OTC 買入後即可領取可領收益"),
    tt("實際領取數量以 OTC 未使用買入額度與可領收益較小者為準"),
    tt("領取的收益計入賬戶 KTB 餘額，可提現或再次質押"),
  ];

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
        aria-label={tt("渦輪規則說明")}
      >
        <div className="relative flex min-h-[33px] items-center justify-center">
          <h2 className="text-center text-[14px] font-semibold leading-[1.4] text-white">{tt("渦輪規則說明")}</h2>
          <button
            type="button"
            aria-label={tt("關閉")}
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

export default function TurbinePage() {
  const tt = useUiText();
  const [amount, setAmount] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [userStake, setUserStake] = useState<UserStakeData | null>(null);
  const [turboQuota, setTurboQuota] = useState<TurboQuota | null>(null);
  const [claims, setClaims] = useState<TurboClaimRecord[]>([]);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const { ensureReady, address } = useWalletGuard();
  const { signMessageAsync } = useSignMessage();

  const refetch = useCallback(async () => {
    const [userResult, quotaResult, claimsResult] = await Promise.all([
      address ? fetchUserStake(address) : Promise.resolve(null),
      address ? fetchTurboQuota(address) : Promise.resolve(null),
      address ? fetchTurboClaims(address) : Promise.resolve([]),
    ]);
    setUserStake(userResult);
    setTurboQuota(quotaResult);
    setClaims(claimsResult);
  }, [address]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const totalUnclaimed = toNum(userStake?.summary?.totalUnclaimed);
  const totalClaimed = toNum(userStake?.summary?.totalClaimed);
  const availableQuota = toNum(turboQuota?.availableQuota);
  const claimableAmount = Math.min(totalUnclaimed, availableQuota);

  const handleMax = () => {
    if (claimableAmount > 0) setAmount(String(floorToDecimals(claimableAmount, 6)));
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
    if (!(availableQuota > 0)) {
      setErrorMessage("當前無 OTC 可用額度");
      return;
    }
    if (Number(trimmed) > claimableAmount + 1e-8) {
      setErrorMessage("領取數量超出當前可領取額度");
      return;
    }

    setPending(true);
    try {
      const userAddress = await ensureReady();
      const timestamp = Date.now();
      const message = await generateOperationHash({
        operationType: TURBO_CLAIM,
        amount: Number(trimmed),
        tokenType: "KTB",
        walletAddress: userAddress,
        timestamp,
      });
      const signature = await signMessageAsync({ message });

      const result = await postWithRetry("/api/turbo/claim", {
        address: userAddress,
        maxAmount: Number(trimmed),
        timestamp,
        signature,
      });
      if (!result.ok) throw new Error(result.error || "領取提交失敗，請重試");

      const actual = toNum((result.data as { actualClaim?: unknown } | undefined)?.actualClaim);
      setSuccessMessage(
        actual > 0
          ? tt("領取成功！實際領取 {amount} KTB", { amount: formatToken(actual, 4) })
          : tt("領取成功！"),
      );
      setAmount("");
      void refetch();
    } catch (error) {
      const rawError = error instanceof Error ? error.message : String(error);
      if (/reject|denied|cancel|user disapproved/i.test(rawError)) {
        setErrorMessage("您已取消操作");
      } else if (/insufficient funds/i.test(rawError)) {
        setErrorMessage("錢包餘額不足以支付交易與手續費");
      } else {
        setErrorMessage(readableError(error));
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen pb-[15px] text-white" style={pageStyle}>
      <div className="mx-auto w-full max-w-[430px] px-[15px]">
        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/turbine/1.webp" title={tt("渦輪收益概覽")} onHelp={() => setRulesOpen(true)}>
            <div className="box-border flex h-6 min-w-[50px] shrink-0 items-center justify-center gap-1 rounded-[15px] px-2 text-[12px] text-[#bd6bff]" style={{ background: "rgba(99, 48, 166, 0.42)" }}>
              {tt("實時")}
            </div>
          </SectionHeading>

          <div className="grid grid-cols-2 gap-[9px]">
            <div className="box-border min-h-[68px] rounded-lg px-3 py-[10px]" style={insetBoxStyle}>
              <div className="text-[12px] text-[#b8bfd5]">{tt("可領取渦輪收益")}</div>
              <div className="mt-[10px] whitespace-nowrap text-[17px] text-[#18e9ed]">
                {formatToken(totalUnclaimed, 4)} <span className="text-[12px] text-[#aeb5cc]">KTB</span>
              </div>
            </div>
            <div className="box-border min-h-[68px] rounded-lg px-3 py-[10px]" style={insetBoxStyle}>
              <div className="text-[12px] text-[#b8bfd5]">{tt("已領取渦輪收益")}</div>
              <div className="mt-[10px] whitespace-nowrap text-[17px] text-[#ffe600]">
                {formatToken(totalClaimed, 4)} <span className="text-[12px] text-[#aeb5cc]">KTB</span>
              </div>
            </div>
          </div>

          <div className="mt-[10px] box-border rounded-lg px-3 pb-[13px] pt-[11px]" style={insetBoxStyle}>
            <div className="text-[12px] text-[#b8bfd5]">{tt("領取方式")}</div>
            <div className="mt-[9px] text-[11.5px] leading-[1.6] text-[#aeb5cc]">
              {tt("OTC 買入後即可領取可領收益，無需再提交鏈上交易。")}
            </div>
          </div>
        </section>

        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/turbine/3.webp" title={tt("渦輪領取")} />

          <div className="box-border rounded-lg px-[10px] pb-[10px] pt-[11px]" style={insetBoxStyle}>
            <div className="mb-[9px] flex items-center justify-between gap-2 text-[13px] text-[#b8bfd5]">
              <span>{tt("領取數量")}</span>
              <span className="text-[#bd5cff]">
                {tt("可提額度：{amount} KTB", { amount: formatToken(claimableAmount, 4) })}
              </span>
            </div>
            <div className="flex h-9 items-center rounded-md border-[0.5px] border-[rgba(150,134,255,0.8)] pl-[9px] pr-[3px]">
              <input
                aria-label={tt("領取數量")}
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
              <span>{tt("領取條件")}</span>
              <span className="max-w-[55%] text-right text-white">{tt("後台 OTC 買入記錄")}</span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>{tt("OTC 可用額度")}</span>
              <span className="max-w-[55%] text-right text-white">{formatToken(availableQuota, 4)} KTB</span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>{tt("實際領取數量")}</span>
              <span className="max-w-[55%] text-right text-white">{tt("以 OTC 可用額度與可領收益較小者為準")}</span>
            </div>
          </div>

          {errorMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#ff6b81]">{tt(errorMessage)}</div>
          ) : null}
          {successMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#59e866]">{tt(successMessage)}</div>
          ) : null}

          <div className="mt-[11px] flex items-center gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={handleClaim}
              className={`box-border flex min-h-8 flex-1 items-center justify-center rounded-[20px] px-[6px] py-[5px] text-center text-[14px] font-semibold text-white ${pending ? "opacity-[0.45]" : ""}`}
              style={actionButtonStyle}
            >
              {pending ? tt("處理中…") : tt("確認領取")}
            </button>
          </div>
        </section>

        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/turbine/4.webp" title={tt("渦輪記錄")} className="mb-[10px]">
            <div className="text-[12px] text-white">{tt("最近 {count} 條", { count: Math.min(claims.length, 5) })}</div>
          </SectionHeading>
          {claims.length === 0 ? (
            <div className="py-[15px] text-center text-[12px] text-[#aeb5cc]">{tt("暫無記錄")}</div>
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
