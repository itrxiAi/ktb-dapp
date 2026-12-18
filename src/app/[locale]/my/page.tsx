"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import Image from "next/image";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { useSignMessage } from "wagmi";
import { isAddress } from "viem";
import { WITHDRAW_OPERATION } from "@/constants";
import { generateOperationHash } from "@/utils/operation";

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
  boxShadow: "inset 0 0 9px rgba(163, 33, 255, 0.55), 0 0 6px rgba(160, 43, 255, 0.35)",
};

const insetBoxStyle: CSSProperties = {
  border: "1px solid rgba(158, 118, 255, 0.8)",
  background: "rgba(7, 14, 75, 0.75)",
  boxShadow: "inset 0 0 6px rgba(100, 54, 220, 0.25)",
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

function formatFeeRatio(ratio: number) {
  if (!Number.isFinite(ratio) || ratio <= 0) return "0%";
  return `${Number((ratio * 100).toFixed(4))}%`;
}

function statusLabel(status?: string) {
  const labels: Record<string, string> = {
    PENDING: "處理中",
    SENDING: "發送中",
    SUBMITTED: "已提交",
    CONFIRMED: "已完成",
    FAILED: "失敗",
    ABORT: "已取消",
    AUDITING: "審核中",
    REFUSED: "已拒絕",
  };
  return labels[status || ""] || status || "--";
}

function SectionHeading({ icon, title }: { icon: string; title: string }) {
  return (
    <div className="mb-[11px] flex items-center gap-[6px] text-[16px] font-semibold text-white">
      <Image src={icon} alt="" width={17} height={17} className="h-[17px] w-[17px] object-contain" />
      <span>{title}</span>
    </div>
  );
}

export default function MyPage() {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { signMessageAsync } = useSignMessage();

  const [user, setUser] = useState<UserInfo | null>(null);
  const [transactions, setTransactions] = useState<WithdrawalRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [withdrawFeeRatio, setWithdrawFeeRatio] = useState(0);
  const [amount, setAmount] = useState("");
  const [tokenType, setTokenType] = useState<AssetType>("KTB");
  const [toAddress, setToAddress] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!address) {
      setUser(null);
      setTransactions([]);
      setLoadError("");
      return;
    }

    setDataLoading(true);
    setLoadError("");
    try {
      const [userRes, txRes] = await Promise.all([
        fetch(`/api/user/info?address=${address}`),
        fetch("/api/user/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, take: 50 }),
        }),
      ]);

      if (userRes.ok) {
        setUser((await userRes.json()) as UserInfo);
      } else {
        setUser(null);
      }

      if (txRes.ok) {
        const json = await txRes.json();
        setTransactions((json.data || []) as WithdrawalRecord[]);
      } else {
        setTransactions([]);
      }

      if (!userRes.ok || !txRes.ok) {
        setLoadError("帳戶資料載入失敗，請稍後重試");
      }
    } catch (error) {
      console.error("Failed to load account data:", error);
      setLoadError("帳戶資料載入失敗，請稍後重試");
    } finally {
      setDataLoading(false);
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
        const ratio = Number(json?.withdrawTokenFeeRatio || 0);
        if (!cancelled && response.ok) {
          setWithdrawFeeRatio(Number.isFinite(ratio) && ratio > 0 ? ratio : 0);
        }
      } catch (error) {
        console.error("Failed to load withdraw fee ratio:", error);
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
  const estimatedFee = amountValid ? numericAmount * withdrawFeeRatio : 0;
  const estimatedNet = amountValid ? Math.max(numericAmount - estimatedFee, 0) : 0;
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
    <div className="min-h-screen pb-[15px] text-white" style={pageStyle}>
      <div className="mx-auto w-full max-w-[430px] px-[15px]">
        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <div className="mb-[11px] flex items-center justify-between gap-2">
            <div className="flex items-center gap-[6px] text-[16px] font-semibold text-white">
              <Image
                src="/static/common/utils/wallet.webp"
                alt=""
                width={17}
                height={17}
                className="h-[17px] w-[17px] object-contain"
              />
              <span>帳戶餘額</span>
            </div>
            <div
              className={`box-border flex h-6 min-w-[50px] shrink-0 items-center justify-center rounded-[15px] px-2 text-[12px] ${
                isConnected ? "text-[#18e9ed]" : "text-[#bd6bff]"
              }`}
              style={{ background: "rgba(99, 48, 166, 0.42)" }}
            >
              {isConnected ? "已連接" : "未連接"}
            </div>
          </div>

          <div className="box-border rounded-lg px-[10px] py-[11px]" style={insetBoxStyle}>
            <div className="flex items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>錢包地址</span>
              {!isConnected ? (
                <button
                  type="button"
                  onClick={() => void open()}
                  className="shrink-0 rounded-[15px] px-[12px] py-[5px] text-[12px] font-semibold text-white"
                  style={actionButtonStyle}
                >
                  連接錢包
                </button>
              ) : null}
            </div>
            <div className="mt-[8px] break-all font-mono text-[12px] leading-[1.55] text-white">
              {isConnected && address ? address : "請連接錢包查看帳戶資料"}
            </div>
          </div>

          <div className="mt-[10px] grid grid-cols-2 gap-[9px]">
            <div className="box-border min-h-[68px] rounded-lg px-3 py-[10px]" style={insetBoxStyle}>
              <div className="text-[12px] text-[#b8bfd5]">KTB 可提餘額</div>
              <div className="mt-[10px] whitespace-nowrap text-[17px] text-[#18e9ed]">
                {fmt(user?.token_points)} <span className="text-[12px] text-[#aeb5cc]">KTB</span>
              </div>
            </div>
            <div className="box-border min-h-[68px] rounded-lg px-3 py-[10px]" style={insetBoxStyle}>
              <div className="text-[12px] text-[#b8bfd5]">USDT 可提餘額</div>
              <div className="mt-[10px] whitespace-nowrap text-[17px] text-[#ffe600]">
                {fmt(user?.usdt_points)} <span className="text-[12px] text-[#aeb5cc]">USDT</span>
              </div>
            </div>
          </div>

          {hasStakedPoints || hasLockedPoints ? (
            <div className="mt-[9px] grid grid-cols-2 gap-[9px]">
              {hasStakedPoints ? (
                <div className="box-border rounded-lg px-3 py-[9px]" style={insetBoxStyle}>
                  <div className="text-[11.5px] text-[#b8bfd5]">質押中 KTB</div>
                  <div className="mt-[6px] text-[15px] text-white">{fmt(user?.token_staked_points)}</div>
                </div>
              ) : null}
              {hasLockedPoints ? (
                <div className="box-border rounded-lg px-3 py-[9px]" style={insetBoxStyle}>
                  <div className="text-[11.5px] text-[#b8bfd5]">鎖定中 KTB</div>
                  <div className="mt-[6px] text-[15px] text-white">{fmt(user?.token_locked_points)}</div>
                </div>
              ) : null}
            </div>
          ) : null}

          {loadError ? <div className="mt-[10px] text-center text-[12px] text-[#ff9d9d]">{loadError}</div> : null}
        </section>

        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/staking/1.webp" title="資產提現" />

          <div className="mb-[10px] grid grid-cols-2 gap-[9px]">
            {(["KTB", "USDT"] as AssetType[]).map((asset) => {
              const active = tokenType === asset;
              return (
                <button
                  key={asset}
                  type="button"
                  onClick={() => setTokenType(asset)}
                  className={`box-border flex h-[36px] items-center justify-center rounded-[8px] text-[14px] font-semibold text-white ${
                    active ? "" : "border"
                  }`}
                  style={active ? actionButtonStyle : insetBoxStyle}
                >
                  {asset}
                </button>
              );
            })}
          </div>

          <div className="box-border rounded-lg px-[10px] pb-[10px] pt-[11px]" style={insetBoxStyle}>
            <div className="mb-[9px] flex items-center justify-between gap-2 text-[13px] text-[#b8bfd5]">
              <span>提現數量</span>
              <span className="text-[#bd5cff]">
                可提餘額：{fmt(available)} {tokenType}
              </span>
            </div>
            <div className="flex h-9 items-center rounded-md border-[0.5px] border-[rgba(150,134,255,0.8)] pl-[9px] pr-[3px]">
              <input
                aria-label="提現數量"
                type="number"
                inputMode="decimal"
                min="0"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0"
                className="min-w-0 flex-1 border-none bg-transparent text-[16px] text-white placeholder-white/60 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={() => setAmount(available > 0 ? String(available) : "0")}
                className="rounded-[5px] bg-[#b64dff] px-[13px] py-[7px] text-[13px] text-white"
              >
                MAX
              </button>
            </div>
            {amountExceeded ? <div className="mt-[7px] text-[11.5px] text-[#ff9d9d]">提現數量超出可提餘額</div> : null}
          </div>

          <div className="mt-[10px] box-border rounded-lg px-[10px] pb-[10px] pt-[11px]" style={insetBoxStyle}>
            <div className="mb-[8px] text-[13px] text-[#b8bfd5]">收款地址</div>
            <input
              aria-label="收款地址"
              value={toAddress}
              onChange={(event) => setToAddress(event.target.value)}
              spellCheck={false}
              placeholder="請輸入收款錢包地址"
              className="h-9 w-full rounded-md border-[0.5px] border-[rgba(150,134,255,0.8)] bg-transparent px-[9px] font-mono text-[12px] text-white placeholder-[#7880aa] outline-none"
            />
            {toAddress && !addressValid ? <div className="mt-[7px] text-[11.5px] text-[#ff9d9d]">收款地址格式不正確</div> : null}
          </div>

          <div className="mt-[10px] box-border rounded-lg px-[10px] py-2" style={insetBoxStyle}>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>手續費比例</span>
              <span className="text-right text-white">{formatFeeRatio(withdrawFeeRatio)}</span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>預計手續費</span>
              <span className="text-right text-white">
                {fmt(estimatedFee, 6)} {tokenType}
              </span>
            </div>
            <div className="flex min-h-7 items-center justify-between gap-[10px] text-[12.5px] text-[#b8bfd5]">
              <span>預計到賬</span>
              <span className="text-right text-[#18e9ed]">
                {fmt(estimatedNet, 6)} {tokenType}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={withdraw}
            disabled={!isConnected || !address || !amountValid || amountExceeded || !addressValid || loading}
            className="mt-[18px] flex h-[45px] w-full items-center justify-center rounded-[30px] text-[16px] font-semibold text-white disabled:opacity-45"
            style={{ background: "linear-gradient(90deg, #5756d5, #b02cff)" }}
          >
            {loading ? "提交中..." : isConnected ? "確認提現" : "請先連接錢包"}
          </button>
          {message ? (
            <div className="mt-[10px] rounded-[8px] px-[10px] py-[9px] text-center text-[12px] leading-[1.5] text-[#ffe8a3]" style={insetBoxStyle}>
              {message}
            </div>
          ) : null}
        </section>

        <section className="mb-[15px] box-border rounded-[10px] p-[13px]" style={panelStyle}>
          <SectionHeading icon="/static/staking/2.webp" title="提現記錄" />

          {transactions.length ? (
            <div className="space-y-[9px]">
              {transactions.map((row) => (
                <div key={row.id} className="box-border rounded-lg px-[10px] py-[10px]" style={insetBoxStyle}>
                  <div className="flex items-center justify-between gap-[10px]">
                    <div className="text-[14px] font-semibold text-white">
                      {fmt(row.amount)} <span className="text-[11px] text-[#aeb5cc]">{row.token_type || "KTB"}</span>
                    </div>
                    <div
                      className={`text-[12px] ${
                        row.status === "CONFIRMED"
                          ? "text-[#59e866]"
                          : row.status === "FAILED" || row.status === "REFUSED"
                            ? "text-[#ff7575]"
                            : "text-[#ffe600]"
                      }`}
                    >
                      {statusLabel(row.status)}
                    </div>
                  </div>
                  <div className="mt-[8px] flex items-center justify-between gap-[10px] text-[11.5px] text-[#aeb5cc]">
                    <span>{formatTime(row.created_at)}</span>
                    <span className="font-mono">{formatHash(row.tx_hash)}</span>
                  </div>
                  {row.error ? <div className="mt-[7px] break-all text-[11.5px] leading-[1.45] text-[#ff9d9d]">{row.error}</div> : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-[15px] text-center text-[12px] text-[#aeb5cc]">
              {dataLoading ? "載入中..." : "暫無提現記錄"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
