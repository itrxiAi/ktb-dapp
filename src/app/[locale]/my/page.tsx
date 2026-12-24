"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { useSignMessage } from "wagmi";
import { isAddress } from "viem";
import { WITHDRAW_OPERATION } from "@/constants";
import { generateOperationHash } from "@/utils/operation";
import { useUiText } from "@/utils/use-ui-text";
import ComingSoonOverlay from "@/components/ui/coming-soon";

type AssetType = "KTB" | "USDT";

type UserInfo = {
  token_points?: unknown;
  usdt_points?: unknown;
  token_staked_points?: unknown;
  token_locked_points?: unknown;
};

type WithdrawalRecord = {
  id: number | string;
  amount?: unknown;
  amount_fee?: unknown;
  token_type?: string;
  status?: string;
  created_at?: string;
  tx_hash?: string | null;
  error?: string | null;
};

const pageStyle: CSSProperties = {
  background: "#08064d url('/static/team/0.webp') center top / cover no-repeat",
  fontFamily: "PingFang SC, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const panelStyle: CSSProperties = {
  border: "1px solid rgba(235, 208, 255, 0.95)",
  background: "linear-gradient(145deg, rgba(23, 15, 104, 0.9), rgba(5, 10, 73, 0.96))",
  boxShadow: "inset 0 0 0.5625rem rgba(163, 33, 255, 0.55), 0 0 0.375rem rgba(160, 43, 255, 0.35)",
};

const insetBoxStyle: CSSProperties = {
  border: "1px solid rgba(158, 118, 255, 0.8)",
  background: "rgba(7, 14, 75, 0.75)",
  boxShadow: "inset 0 0 0.375rem rgba(100, 54, 220, 0.25)",
};

const actionButtonStyle: CSSProperties = {
  background: "linear-gradient(90deg, #6253d9, #a326ff)",
};

function toNumber(value: unknown) {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function fmt(value: unknown, digits = 4) {
  return toNumber(value).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function formatHash(hash?: string | null) {
  if (!hash) return "--";
  if (hash.length <= 14) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-6)}`;
}

function formatTime(value?: string) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatFeeRatio(ratio: number | null) {
  if (ratio == null || !Number.isFinite(ratio) || ratio < 0) return "--";
  if (ratio === 0) return "0%";
  return `${Number((ratio * 100).toFixed(4))}%`;
}

type UiTextTranslator = (source: string, values?: Record<string, string | number>) => string;

function statusLabel(status: string | undefined, tt: UiTextTranslator) {
  const labels: Record<string, string> = {
    PENDING: tt("處理中"),
    SENDING: tt("發送中"),
    SUBMITTED: tt("已提交"),
    CONFIRMED: tt("已完成"),
    FAILED: tt("失敗"),
    ABORT: tt("已取消"),
    AUDITING: tt("審核中"),
    REFUSED: tt("已拒絕"),
  };
  return labels[status || ""] || status || "--";
}

function SectionHeading({ icon, title }: { icon: string; title: string }) {
  return (
    <div className="mb-[0.6875rem] flex items-center gap-[0.375rem] text-[1rem] font-semibold text-white">
      <Image src={icon} alt="" width={17} height={17} className="h-[1.0625rem] w-[1.0625rem] object-contain" />
      <span>{title}</span>
    </div>
  );
}

export default function MyPage() {
  const tt = useUiText();
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { signMessageAsync } = useSignMessage();

  const [user, setUser] = useState<UserInfo | null>(null);
  const [transactions, setTransactions] = useState<WithdrawalRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [withdrawFeeRatio, setWithdrawFeeRatio] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [tokenType, setTokenType] = useState<AssetType>("KTB");
  const [toAddress, setToAddress] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    if (!address) {
      setUser(null);
      setTransactions([]);
      setLoadFailed(false);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setLoadFailed(false);
    setUser(null);
    setTransactions([]);
    try {
      const [userRes, txRes] = await Promise.all([
        fetch(`/api/user/info?address=${address}`),
        fetch("/api/user/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, take: 50 }),
        }),
      ]);
      const [userJson, txJson] = await Promise.all([
        userRes.ok ? userRes.json() : Promise.resolve(null),
        txRes.ok ? txRes.json() : Promise.resolve(null),
      ]);
      if (sequence !== loadSequence.current) return;

      setUser(userRes.ok ? (userJson as UserInfo) : null);
      setTransactions(txRes.ok ? ((txJson?.data || []) as WithdrawalRecord[]) : []);

      if (!userRes.ok || !txRes.ok) {
        setLoadFailed(true);
      }
    } catch (error) {
      console.error("Failed to load account data:", error);
      if (sequence === loadSequence.current) setLoadFailed(true);
    } finally {
      if (sequence === loadSequence.current) setDataLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setToAddress(address || "");
  }, [address]);

  useEffect(() => {
    let cancelled = false;

    async function loadEnv() {
      try {
        const response = await fetch("/api/info/env");
        const json = await response.json().catch(() => null);
        const ratio = Number(json?.withdrawTokenFeeRatio);
        if (!cancelled) {
          setWithdrawFeeRatio(response.ok && Number.isFinite(ratio) && ratio >= 0 ? ratio : null);
        }
      } catch (error) {
        console.error("Failed to load withdraw fee ratio:", error);
        if (!cancelled) setWithdrawFeeRatio(null);
      }
    }

    void loadEnv();
    return () => {
      cancelled = true;
    };
  }, []);

  const available = useMemo(
    () => (tokenType === "USDT" ? toNumber(user?.usdt_points) : toNumber(user?.token_points)),
    [user, tokenType],
  );

  const numericAmount = Number(amount);
  const amountValid = amount.trim() !== "" && Number.isFinite(numericAmount) && numericAmount > 0;
  const amountExceeded = amountValid && numericAmount > available;
  const addressValid = isAddress(toAddress || "");
  const estimatedFee = amountValid && withdrawFeeRatio != null ? numericAmount * withdrawFeeRatio : null;
  const estimatedNet = amountValid && estimatedFee != null ? Math.max(numericAmount - estimatedFee, 0) : null;
  const hasStakedPoints = toNumber(user?.token_staked_points) > 0;
  const hasLockedPoints = toNumber(user?.token_locked_points) > 0;

  async function withdraw() {
    if (!address || !isConnected) {
      setMessage("請先連接錢包");
      void open();
      return;
    }
    if (!amountValid) {
      setMessage("請輸入有效的提現數量");
      return;
    }
    if (amountExceeded) {
      setMessage("提現數量超出可提餘額");
      return;
    }
    if (!addressValid) {
      setMessage("收款地址格式不正確");
      return;
    }

    setLoading(true);
    setMessage("");
    try {
      const timestamp = Date.now();
      const messageToSign = await generateOperationHash({
        operationType: WITHDRAW_OPERATION,
        amount: numericAmount,
        tokenType,
        walletAddress: address,
        description: toAddress,
        timestamp,
      });
      const signature = await signMessageAsync({ message: messageToSign });
      const response = await fetch("/api/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: numericAmount,
          walletAddress: address,
          timestamp,
          signature,
          description: toAddress,
          tokenType,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || json.message || "提現失敗，請重試");

      setMessage("提現申請已提交");
      setAmount("");
      await load();
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      setMessage(/reject|denied|cancel/i.test(raw) ? "您已取消簽名" : raw);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen pb-[0.9375rem] text-white" style={pageStyle}>
        <ComingSoonOverlay />
      <div className="mx-auto w-full max-w-[26.875rem] px-[0.9375rem]">
        <section className="mb-[0.9375rem] box-border rounded-[0.625rem] p-[0.8125rem]" style={panelStyle}>
          <div className="mb-[0.6875rem] flex items-center justify-between gap-2">
            <div className="flex items-center gap-[0.375rem] text-[1rem] font-semibold text-white">
              <Image
                src="/static/common/utils/wallet.webp"
                alt=""
                width={17}
                height={17}
                className="h-[1.0625rem] w-[1.0625rem] object-contain"
              />
              <span>{tt("帳戶餘額")}</span>
            </div>
            <div
              className={`box-border flex h-6 min-w-[3.125rem] shrink-0 items-center justify-center rounded-[0.9375rem] px-2 text-[0.75rem] ${
                isConnected ? "text-[#18e9ed]" : "text-[#bd6bff]"
              }`}
              style={{ background: "rgba(99, 48, 166, 0.42)" }}
            >
              {isConnected ? tt("已連接") : tt("未連接")}
            </div>
          </div>

          <div className="box-border rounded-lg px-[0.625rem] py-[0.6875rem]" style={insetBoxStyle}>
            <div className="flex items-center justify-between gap-[0.625rem] text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt("錢包地址")}</span>
              {!isConnected ? (
                <button
                  type="button"
                  onClick={() => void open()}
                  className="shrink-0 rounded-[0.9375rem] px-[0.75rem] py-[0.3125rem] text-[0.75rem] font-semibold text-white"
                  style={actionButtonStyle}
                >
                  {tt("連接錢包")}
                </button>
              ) : null}
            </div>
            <div className="mt-[0.5rem] break-all font-mono text-[0.75rem] leading-[1.55] text-white">
              {isConnected && address ? address : tt("請連接錢包查看帳戶資料")}
            </div>
          </div>

          <div className="mt-[0.625rem] grid grid-cols-2 gap-[0.5625rem]">
            <div className="box-border min-h-[4.25rem] rounded-lg px-3 py-[0.625rem]" style={insetBoxStyle}>
              <div className="text-[0.75rem] text-[#b8bfd5]">{tt("KTB 可提餘額")}</div>
              <div className="mt-[0.625rem] whitespace-nowrap text-[1.0625rem] text-[#18e9ed]">
                {user ? fmt(user.token_points) : dataLoading ? tt("載入中...") : "--"} <span className="text-[0.75rem] text-[#aeb5cc]">KTB</span>
              </div>
            </div>
            <div className="box-border min-h-[4.25rem] rounded-lg px-3 py-[0.625rem]" style={insetBoxStyle}>
              <div className="text-[0.75rem] text-[#b8bfd5]">{tt("USDT 可提餘額")}</div>
              <div className="mt-[0.625rem] whitespace-nowrap text-[1.0625rem] text-[#ffe600]">
                {user ? fmt(user.usdt_points) : dataLoading ? tt("載入中...") : "--"} <span className="text-[0.75rem] text-[#aeb5cc]">USDT</span>
              </div>
            </div>
          </div>

          {hasStakedPoints || hasLockedPoints ? (
            <div className="mt-[0.5625rem] grid grid-cols-2 gap-[0.5625rem]">
              {hasStakedPoints ? (
                <div className="box-border rounded-lg px-3 py-[0.5625rem]" style={insetBoxStyle}>
                  <div className="text-[0.7188rem] text-[#b8bfd5]">{tt("質押中 KTB")}</div>
                  <div className="mt-[0.375rem] text-[0.9375rem] text-white">{fmt(user?.token_staked_points)}</div>
                </div>
              ) : null}
              {hasLockedPoints ? (
                <div className="box-border rounded-lg px-3 py-[0.5625rem]" style={insetBoxStyle}>
                  <div className="text-[0.7188rem] text-[#b8bfd5]">{tt("鎖定中 KTB")}</div>
                  <div className="mt-[0.375rem] text-[0.9375rem] text-white">{fmt(user?.token_locked_points)}</div>
                </div>
              ) : null}
            </div>
          ) : null}

          {loadFailed ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] text-[#ff9d9d]">{tt("帳戶資料載入失敗，請稍後重試")}</div>
          ) : null}
        </section>

        <section className="mb-[0.9375rem] box-border rounded-[0.625rem] p-[0.8125rem]" style={panelStyle}>
          <SectionHeading icon="/static/staking/1.webp" title={tt("資產提現")} />

          <div className="mb-[0.625rem] grid grid-cols-2 gap-[0.5625rem]">
            {(["KTB", "USDT"] as AssetType[]).map((asset) => {
              const active = tokenType === asset;
              return (
                <button
                  key={asset}
                  type="button"
                  onClick={() => setTokenType(asset)}
                  className={`box-border flex h-[2.25rem] items-center justify-center rounded-[0.5rem] text-[0.875rem] font-semibold text-white ${
                    active ? "" : "border"
                  }`}
                  style={active ? actionButtonStyle : insetBoxStyle}
                >
                  {asset}
                </button>
              );
            })}
          </div>

          <div className="box-border rounded-lg px-[0.625rem] pb-[0.625rem] pt-[0.6875rem]" style={insetBoxStyle}>
            <div className="mb-[0.5625rem] flex items-center justify-between gap-2 text-[0.8125rem] text-[#b8bfd5]">
              <span>{tt("提現數量")}</span>
              <span className="text-[#bd5cff]">
                {tt("可提餘額：{amount} {tokenType}", { amount: user ? fmt(available) : "--", tokenType })}
              </span>
            </div>
            <div className="flex h-9 items-center rounded-md border-[0.5px] border-[rgba(150,134,255,0.8)] pl-[0.5625rem] pr-[0.1875rem]">
              <input
                aria-label={tt("提現數量")}
                type="number"
                inputMode="decimal"
                min="0"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0"
                className="min-w-0 flex-1 border-none bg-transparent text-[1rem] text-white placeholder-white/60 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={() => setAmount(available > 0 ? String(available) : "0")}
                disabled={!user || available <= 0}
                className="rounded-[0.3125rem] bg-[#b64dff] px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-white disabled:opacity-45"
              >
                MAX
              </button>
            </div>
            {amountExceeded ? <div className="mt-[0.4375rem] text-[0.7188rem] text-[#ff9d9d]">{tt("提現數量超出可提餘額")}</div> : null}
          </div>

          <div className="mt-[0.625rem] box-border rounded-lg px-[0.625rem] pb-[0.625rem] pt-[0.6875rem]" style={insetBoxStyle}>
            <div className="mb-[0.5rem] text-[0.8125rem] text-[#b8bfd5]">{tt("收款地址")}</div>
            <input
              aria-label={tt("收款地址")}
              value={toAddress}
              onChange={(event) => setToAddress(event.target.value)}
              spellCheck={false}
              placeholder={tt("請輸入收款錢包地址")}
              className="h-9 w-full rounded-md border-[0.5px] border-[rgba(150,134,255,0.8)] bg-transparent px-[0.5625rem] font-mono text-[0.75rem] text-white placeholder-[#7880aa] outline-none"
            />
            {toAddress && !addressValid ? <div className="mt-[0.4375rem] text-[0.7188rem] text-[#ff9d9d]">{tt("收款地址格式不正確")}</div> : null}
          </div>

          <div className="mt-[0.625rem] box-border rounded-lg px-[0.625rem] py-2" style={insetBoxStyle}>
            <div className="flex min-h-7 items-center justify-between gap-[0.625rem] text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt("手續費比例")}</span>
              <span className="text-right text-white">{formatFeeRatio(withdrawFeeRatio)}</span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[0.625rem] text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt("預計手續費")}</span>
              <span className="text-right text-white">
                {estimatedFee == null ? "--" : `${fmt(estimatedFee, 6)} ${tokenType}`}
              </span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[0.625rem] text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt("預計到賬")}</span>
              <span className="text-right text-[#18e9ed]">
                {estimatedNet == null ? "--" : `${fmt(estimatedNet, 6)} ${tokenType}`}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={withdraw}
            disabled={!isConnected || !address || !amountValid || amountExceeded || !addressValid || loading}
            className="mt-[1.125rem] flex h-[2.8125rem] w-full items-center justify-center rounded-[1.875rem] text-[1rem] font-semibold text-white disabled:opacity-45"
            style={{ background: "linear-gradient(90deg, #5756d5, #b02cff)" }}
          >
            {loading ? tt("提交中...") : isConnected ? tt("確認提現") : tt("請先連接錢包")}
          </button>
          {message ? (
            <div className="mt-[0.625rem] rounded-[0.5rem] px-[0.625rem] py-[0.5625rem] text-center text-[0.75rem] leading-[1.5] text-[#ffe8a3]" style={insetBoxStyle}>
              {tt(message)}
            </div>
          ) : null}
        </section>

        <section className="mb-[0.9375rem] box-border rounded-[0.625rem] p-[0.8125rem]" style={panelStyle}>
          <SectionHeading icon="/static/staking/2.webp" title={tt("提現記錄")} />

          {transactions.length ? (
            <div className="space-y-[0.5625rem]">
              {transactions.map((row) => (
                <div key={row.id} className="box-border rounded-lg px-[0.625rem] py-[0.625rem]" style={insetBoxStyle}>
                  <div className="flex items-center justify-between gap-[0.625rem]">
                    <div className="text-[0.875rem] font-semibold text-white">
                      {fmt(row.amount)} <span className="text-[0.6875rem] text-[#aeb5cc]">{row.token_type || "KTB"}</span>
                    </div>
                    <div
                      className={`text-[0.75rem] ${
                        row.status === "CONFIRMED"
                          ? "text-[#59e866]"
                          : row.status === "FAILED" || row.status === "REFUSED"
                            ? "text-[#ff7575]"
                            : "text-[#ffe600]"
                      }`}
                    >
                      {statusLabel(row.status, tt)}
                    </div>
                  </div>
                  <div className="mt-[0.5rem] flex items-center justify-between gap-[0.625rem] text-[0.7188rem] text-[#aeb5cc]">
                    <span>{formatTime(row.created_at)}</span>
                    <span className="font-mono">{formatHash(row.tx_hash)}</span>
                  </div>
                  {toNumber(row.amount_fee) > 0 ? (
                    <div className="mt-[0.4375rem] flex items-center justify-between gap-[0.625rem] text-[0.7188rem] text-[#aeb5cc]">
                      <span>{tt("手續費")}</span>
                      <span>{fmt(row.amount_fee, 6)} {row.token_type || "KTB"}</span>
                    </div>
                  ) : null}
                  {row.error ? <div className="mt-[0.4375rem] break-all text-[0.7188rem] leading-[1.45] text-[#ff9d9d]">{row.error}</div> : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-[0.9375rem] text-center text-[0.75rem] text-[#aeb5cc]">
              {dataLoading ? tt("載入中...") : tt("暫無提現記錄")}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
