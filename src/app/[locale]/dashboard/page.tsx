"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppKitAccount } from "@reown/appkit/react";
import { readContract } from "@wagmi/core";
import { formatUnits, isAddress } from "viem";
import { config } from "@/config/wagmi";
import { erc20Abi } from "@/lib/abis";
import { KTB_DECIMALS } from "@/constants";
import { useUiText } from "@/utils/use-ui-text";
import ComingSoonOverlay from "@/components/ui/coming-soon";

interface Candle {
  timestamp: string;
  open: string;
  close: string;
  high: string;
  low: string;
  volume: string;
}

interface FlowRecord {
  id: number;
  source_type: string;
  generation: number | null;
  amount: string | number;
  amount_usdt: string | number;
  asset: string;
  status: string;
  created_at: string;
}

const panelClass =
  "box-border rounded-[0.625rem] border border-[rgba(216,203,252,0.95)] bg-[linear-gradient(145deg,rgba(23,15,104,0.88),rgba(5,10,73,0.94))] shadow-[inset_0_0_0.625rem_rgba(128,80,255,0.65),inset_0_0_0.1875rem_rgba(190,185,255,0.5),0_0_0.4375rem_rgba(130,100,255,0.55),0_0_1rem_rgba(110,90,255,0.22)]";

const FLOW_TYPE_KEYS: Record<string, string> = {
  STAKE_REWARD: "質押收益",
  GENERATION: "代際收益",
  TEAM: "團隊收益",
  NODE_DIVIDEND: "節點分紅",
};

const FILTER_OPTIONS = [
  { value: "ALL", labelKey: "全部" },
  { value: "STAKE_REWARD", labelKey: "質押收益" },
  { value: "GENERATION", labelKey: "代際收益" },
  { value: "TEAM", labelKey: "團隊收益" },
  { value: "NODE_DIVIDEND", labelKey: "節點分紅" },
] as const;

function toNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Thousands-separated, up to `digits` decimals, trailing zeros trimmed. */
function formatAmount(value: number | null, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "--";
  const fixed = value.toFixed(digits);
  const trimmed = String(parseFloat(fixed));
  const [intPart, decPart] = trimmed.split(".");
  const grouped = Number(intPart).toLocaleString("en-US");
  return decPart ? `${grouped}.${decPart}` : grouped;
}

function formatPrice(value: number | null): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return "--";
  return String(parseFloat(value.toFixed(6)));
}

function formatAxisPrice(value: number): string {
  if (!Number.isFinite(value)) return "--";
  return String(parseFloat(value.toFixed(4)));
}

function formatFlowTime(value?: string): string {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatAxisDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "--";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function ChartIcon() {
  return (
    <svg width="0.875rem" height="0.875rem" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="dashboard-chart-icon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4c8ff" />
          <stop offset="0.52" stopColor="#c78bff" />
          <stop offset="1" stopColor="#8237ef" />
        </linearGradient>
      </defs>
      <rect width="28" height="28" rx="5" fill="url(#dashboard-chart-icon)" />
      <path d="M7 13.5h5l3-3 3 2 4-5" fill="none" stroke="#17102f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 7h4v4" fill="none" stroke="#17102f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 20v-5M14 20v-7M20 20v-9" stroke="#17102f" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M18.5 10.5l2-2.5" stroke="#2455df" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function TransactionsIcon() {
  return (
    <svg width="0.875rem" height="0.875rem" viewBox="0 0 29 28" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="dashboard-transactions-icon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4c8ff" />
          <stop offset="0.52" stopColor="#c78bff" />
          <stop offset="1" stopColor="#8237ef" />
        </linearGradient>
      </defs>
      <path d="M1.5 1.5h22v25l-3.2-2.4-3 2.4-3-2.4-3 2.4-3-2.4-3 2.4-2.8-2.2z" fill="url(#dashboard-transactions-icon)" />
      <path d="M7.5 9h13M7.5 14h13" stroke="#17102f" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="0.5625rem" height="0.375rem" viewBox="0 0 9 6" aria-hidden="true" className="shrink-0">
      <path d="M1.3 1.2l3.2 3.2 3.2-3.2" fill="none" stroke="#b8bdcf" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-[0.375rem] text-[1rem] font-semibold leading-normal text-white">
      {icon}
      <span>{children}</span>
    </div>
  );
}

interface ChartPoint {
  t: number;
  v: number;
}

interface ChartState {
  loading: boolean;
  empty: boolean;
  linePath?: string;
  areaPath?: string;
  yLabels?: string[];
  xLabels?: string[];
  width?: number;
  height?: number;
}

export default function DashboardPage() {
  const tt = useUiText();
  const { address, isConnected } = useAppKitAccount();

  const [poolKtb, setPoolKtb] = useState<number | null>(null);
  const [priceUsdt, setPriceUsdt] = useState<number | null>(null);
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [ktbTokenAddress, setKtbTokenAddress] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [flows, setFlows] = useState<FlowRecord[]>([]);
  const [flowsLoaded, setFlowsLoaded] = useState(false);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterOpen, setFilterOpen] = useState(false);

  // Global data: pool reserve, token price, price candles, env (token address).
  useEffect(() => {
    let cancelled = false;

    async function loadGlobal() {
      const [poolRes, priceRes, candlesRes, envRes] = await Promise.allSettled([
        fetch("/api/token/pool").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/token/price/info").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/token/price/candles?interval=ONE_DAY").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/info/env").then((r) => (r.ok ? r.json() : null)),
      ]);
      if (cancelled) return;

      if (poolRes.status === "fulfilled") {
        const ktb = Number(poolRes.value?.data?.ktbReserve);
        if (Number.isFinite(ktb) && ktb > 0) setPoolKtb(ktb);
      }
      if (priceRes.status === "fulfilled") {
        const price = Number(priceRes.value?.data?.currentPrice);
        if (Number.isFinite(price) && price > 0) setPriceUsdt(price);
      }
      if (candlesRes.status === "fulfilled") {
        setCandles(Array.isArray(candlesRes.value?.candles) ? (candlesRes.value.candles as Candle[]) : []);
      } else {
        setCandles([]);
      }
      if (envRes.status === "fulfilled") {
        const token = envRes.value?.ktbAddress || envRes.value?.tokenAddress;
        if (typeof token === "string" && isAddress(token)) setKtbTokenAddress(token);
      }
    }

    void loadGlobal();
    return () => {
      cancelled = true;
    };
  }, []);

  // Wallet on-chain KTB balance.
  useEffect(() => {
    if (!isConnected || !address || !ktbTokenAddress) {
      setWalletBalance(null);
      return;
    }
    let cancelled = false;
    readContract(config, {
      address: ktbTokenAddress as `0x${string}`,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [address as `0x${string}`],
    })
      .then((value) => {
        if (cancelled) return;
        const balance = Number(formatUnits(value as bigint, KTB_DECIMALS));
        setWalletBalance(Number.isFinite(balance) ? balance : null);
      })
      .catch((error) => {
        console.error("Failed to read wallet KTB balance:", error);
        if (!cancelled) setWalletBalance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isConnected, address, ktbTokenAddress]);

  // User fund flows (reward / income records).
  useEffect(() => {
    if (!isConnected || !address) {
      setFlows([]);
      setFlowsLoaded(false);
      return;
    }
    let cancelled = false;
    setFlowsLoaded(false);
    fetch("/api/user/flows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, take: 50 }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`flows ${response.status}`);
        return response.json();
      })
      .then((result) => {
        if (cancelled) return;
        setFlows(Array.isArray(result?.data) ? (result.data as FlowRecord[]) : []);
        setFlowsLoaded(true);
      })
      .catch((error) => {
        console.error("Failed to load fund flows:", error);
        if (!cancelled) {
          setFlows([]);
          setFlowsLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isConnected, address]);

  const estimatedValue = walletBalance != null && priceUsdt != null ? walletBalance * priceUsdt : null;

  const stats = [
    { label: "底池總量", value: poolKtb != null ? `${formatAmount(poolKtb)} KTB` : "--" },
    { label: "當前KTB價格", value: priceUsdt != null ? `${formatPrice(priceUsdt)} USDT` : "--" },
    {
      label: "我的餘額",
      value: isConnected && walletBalance != null ? `${formatAmount(walletBalance)} KTB` : "--",
    },
    {
      label: "幣值估算",
      value: isConnected && estimatedValue != null ? `${formatAmount(estimatedValue)} USDT` : "--",
    },
  ];

  const chart = useMemo<ChartState>(() => {
    if (!candles) return { loading: true, empty: false };
    const points: ChartPoint[] = candles
      .map((candle) => ({ t: new Date(candle.timestamp).getTime(), v: Number(candle.close) }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0)
      .sort((a, b) => a.t - b.t);
    if (!points.length) return { loading: false, empty: true };

    const series = points.length === 1 ? [points[0], points[0]] : points;
    const values = series.map((point) => point.v);
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) {
      min = min * 0.95;
      max = max * 1.05 || 1;
    }
    const range = max - min;

    const width = 300;
    const height = 135;
    const padX = 4;
    const padY = 8;
    const stepX = series.length > 1 ? (width - padX * 2) / (series.length - 1) : 0;
    const coords = series.map((point, index) => {
      const x = padX + stepX * index;
      const y = padY + (1 - (point.v - min) / range) * (height - padY * 2);
      return [x, y] as const;
    });
    const linePath = coords.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
    const areaPath = `${linePath} L${coords[coords.length - 1][0].toFixed(2)},${height} L${coords[0][0].toFixed(2)},${height} Z`;

    const yLabels = [0, 1, 2, 3].map((step) => formatAxisPrice(max - (range * step) / 3));

    const xIndexes = [0, 1, 2, 3].map((step) => Math.round((step * (points.length - 1)) / 3));
    const xLabels = xIndexes.map((index) => formatAxisDate(points[index].t));

    return { loading: false, empty: false, linePath, areaPath, yLabels, xLabels, width, height };
  }, [candles]);

  const filteredFlows = useMemo(
    () => (filterType === "ALL" ? flows : flows.filter((flow) => flow.source_type === filterType)),
    [flows, filterType],
  );

  const activeFilterLabel = FILTER_OPTIONS.find((option) => option.value === filterType)?.labelKey || "全部";

  return (
    <div
      className="mx-auto min-h-screen w-full max-w-[26.875rem] bg-[#08064d] px-[0.9375rem] pb-[0.9375rem] text-white"
      style={{
        backgroundImage: "linear-gradient(145deg, rgba(30, 0, 92, 0.18), rgba(0, 5, 63, 0.42))",
        backgroundPosition: "center top",
        backgroundRepeat: "no-repeat",
        backgroundSize: "cover",
      }}
    >
        <ComingSoonOverlay />
      <section className="grid grid-cols-2 gap-x-[0.6875rem] gap-y-[0.9375rem]">
        {stats.map((item) => (
          <div
            key={item.label}
            className={`${panelClass} flex h-[5.3125rem] flex-col items-center justify-center overflow-hidden whitespace-nowrap px-[0.375rem]`}
          >
            <div className="mb-[0.5625rem] text-[0.8125rem] leading-normal text-[#b8bdcf]">{tt(item.label)}</div>
            <div className="max-w-full overflow-hidden text-ellipsis text-[0.9375rem] leading-[1.2] text-[#18e9ed]">
              {item.value}
            </div>
          </div>
        ))}
      </section>

      <section className={`${panelClass} mt-[0.9375rem] px-[0.8125rem] pb-[0.9375rem] pt-[0.875rem]`}>
        <SectionTitle icon={<ChartIcon />}>{tt("價格走勢")}</SectionTitle>

        <div className="mt-[0.9375rem] flex h-[11.25rem]">
          <div className="flex h-[8.4375rem] w-[4.125rem] flex-col justify-between text-[0.6875rem] font-semibold leading-normal text-[#aeb1c9]">
            {(chart.empty || chart.loading ? ["--", "--", "--", "--"] : chart.yLabels || []).map((label, index) => (
              <span key={index}>{label}</span>
            ))}
          </div>

          <div className="relative mt-[0.3125rem] h-[8.4375rem] flex-1 border-b border-b-[rgba(110,111,170,0.25)]">
            <div className="absolute left-0 right-0 top-0 h-px bg-[rgba(148,145,192,0.2)]" />
            <div className="absolute left-0 right-0 top-1/4 h-px bg-[rgba(148,145,192,0.2)]" />
            <div className="absolute left-0 right-0 top-[55%] h-px bg-[rgba(148,145,192,0.2)]" />
            <div className="absolute left-0 right-0 top-[80%] h-px bg-[rgba(148,145,192,0.2)]" />

            {!chart.loading && !chart.empty && chart.linePath ? (
              <svg
                className="absolute inset-0 h-full w-full"
                viewBox={`0 0 ${chart.width} ${chart.height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="dashboard-price-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#18e9ed" stopOpacity="0.35" />
                    <stop offset="1" stopColor="#18e9ed" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={chart.areaPath} fill="url(#dashboard-price-area)" />
                <path d={chart.linePath} fill="none" stroke="#18e9ed" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
            ) : null}

            {!chart.loading && chart.empty ? (
              <div className="absolute inset-0 flex items-center justify-center text-[0.75rem] leading-normal text-[#aeb1c9]">
                {tt("暫無數據")}
              </div>
            ) : null}

            <div className="absolute left-0 right-0 top-[calc(100%+0.5625rem)] flex justify-around whitespace-nowrap text-[0.75rem] font-semibold leading-normal text-[#aeb1c9]">
              {(chart.empty || chart.loading ? ["--", "--", "--", "--"] : chart.xLabels || []).map((label, index) => (
                <span key={index}>{label}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={`${panelClass} mt-[0.9375rem] px-[0.875rem] pb-[0.9375rem] pt-[0.6875rem]`}>
        <div className="mb-[0.625rem] flex items-center justify-between">
          <SectionTitle icon={<TransactionsIcon />}>{tt("資金流水")}</SectionTitle>
          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((open) => !open)}
              className="flex items-center gap-[0.3125rem] rounded-[1.25rem] border-[0.5px] border-[rgba(205,190,255,0.75)] bg-transparent px-[0.5625rem] py-[0.1875rem] text-[0.75rem] leading-normal text-[#b8bdcf]"
            >
              {filterType === "ALL" ? tt("類型") : tt(activeFilterLabel)}
              <ChevronDownIcon />
            </button>
            {filterOpen ? (
              <div
                className="fixed inset-0 z-10"
                aria-hidden="true"
                onClick={() => setFilterOpen(false)}
              />
            ) : null}
            {filterOpen ? (
              <div className="absolute right-0 top-[calc(100%+0.375rem)] z-20 min-w-[6rem] overflow-hidden rounded-[0.5rem] border border-[rgba(205,190,255,0.75)] bg-[#17105f] shadow-[0_0.25rem_0.875rem_rgba(0,0,0,0.45)]">
                {FILTER_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setFilterType(option.value);
                      setFilterOpen(false);
                    }}
                    className={`block w-full whitespace-nowrap px-[0.75rem] py-[0.5rem] text-left text-[0.75rem] leading-normal ${
                      filterType === option.value ? "bg-[rgba(130,100,255,0.28)] text-[#18e9ed]" : "text-[#b8bdcf]"
                    }`}
                  >
                    {tt(option.labelKey)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {filteredFlows.length ? (
          <div>
            {filteredFlows.map((flow) => (
              <div key={flow.id} className="flex items-center justify-between border-t border-t-[rgba(110,111,170,0.18)] py-[0.625rem] first:border-t-0">
                <div className="min-w-0">
                  <div className="text-[0.8125rem] leading-normal text-white">{tt(FLOW_TYPE_KEYS[flow.source_type] || flow.source_type)}</div>
                  <div className="mt-[0.25rem] text-[0.6875rem] leading-normal text-[#aeb1c9]">{formatFlowTime(flow.created_at)}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[0.875rem] font-semibold leading-normal text-[#18e9ed]">
                    +{formatAmount(toNum(flow.amount), 4)} {flow.asset || "KTB"}
                  </div>
                  <div className="mt-[0.25rem] text-[0.6875rem] leading-normal text-[#aeb1c9]">
                    ≈{formatAmount(toNum(flow.amount_usdt), 2)} USDT
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="pb-[0.625rem] pt-[1.25rem] text-center text-[0.75rem] leading-normal text-[#aeb1c9]">
            {!isConnected || flowsLoaded ? tt("暫無資金流水") : tt("載入中...")}
          </div>
        )}
      </section>
    </div>
  );
}
