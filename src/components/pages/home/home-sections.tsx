"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { GENESIS_SALE_DURATION_DAYS, NODE_SALE_START_AT } from "@/constants";
import { useUiText } from "@/utils/use-ui-text";
import ComingSoonOverlay from "@/components/ui/coming-soon";
import {
  ClockIcon,
  GemIcon,
  ShieldIcon,
  TrophyIcon,
} from "./icons";

const cardBg = (path: string): CSSProperties => ({
  backgroundImage: `url('${path}')`,
  backgroundPosition: "center",
  backgroundRepeat: "no-repeat",
  backgroundSize: "100% 100%",
});

function GlobalCardApply() {
  const tt = useUiText();
  const [showComingSoon, setShowComingSoon] = useState(false);

  return (
    <section className="relative mt-5 overflow-hidden rounded-[0.625rem]" style={cardBg("/assets/5-2ukUdeyT.png")}>
      <div className="relative flex items-center pb-[1.2813rem] pl-[4.6875rem] pr-[0.625rem] pt-[1.0625rem]">
        <div className="min-w-0">
          <div className="text-base font-medium leading-[1.3] text-white">{tt("全球通申請")}</div>
          <div className="mt-[0.0625rem] text-[0.6875rem] leading-[1.35] text-[#a19fe8]">{tt("全球通用虛擬卡·秒級開通")}</div>
        </div>
        <button
          type="button"
          onClick={() => setShowComingSoon(true)}
          className="ml-auto flex shrink-0 items-center gap-[0.2813rem] rounded-[0.625rem] bg-[linear-gradient(90deg,#f34efa_0%,#3d24f8_100%)] px-[0.6875rem] py-[0.375rem] text-[0.6875rem] leading-none text-white"
        >
          {tt("立即申請")}
          <span className="text-[0.8125rem] leading-none">›</span>
        </button>
      </div>
      {showComingSoon && <ComingSoonOverlay transient onDone={() => setShowComingSoon(false)} />}
    </section>
  );
}

// Genesis recruitment deadline = sale start + 60 days. The start string carries its own
// +08:00 offset, so `new Date(...)` parses it correctly without manual timezone math.
const GENESIS_SALE_END_MS =
  new Date(NODE_SALE_START_AT).getTime() + GENESIS_SALE_DURATION_DAYS * 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function GenesisCountdownCard() {
  const tt = useUiText();
  // now 初始为 0，挂载后才启动计时，避免 SSR/水合时间不一致导致 hydration mismatch
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const remainingMs = now > 0 ? Math.max(0, GENESIS_SALE_END_MS - now) : 0;
  const ended = now > 0 && remainingMs <= 0;
  const days = Math.floor(remainingMs / 86_400_000);
  const hours = Math.floor(remainingMs / 3_600_000) % 24;
  const minutes = Math.floor(remainingMs / 60_000) % 60;

  const countdownItems = [
    { key: "days", value: now > 0 ? pad2(days) : "--", unit: tt("天") },
    { key: "hours", value: now > 0 ? pad2(hours) : "--", unit: tt("時") },
    { key: "minutes", value: now > 0 ? pad2(minutes) : "--", unit: tt("分") },
  ];

  return (
    <section className="relative mt-5 rounded-[0.875rem] px-[0.625rem] py-6 pl-[0.9375rem]" style={cardBg("/static/ktb/7.webp")}>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-[0.4375rem] text-base leading-none text-white">
          <ClockIcon className="h-[1.5625rem] w-[1.5625rem] text-[#ff5f9d]" />
          {tt("創世節點倒計時")}
        </h2>
        <div className="rounded-[0.6875rem] border border-[#6f1e41] px-2 py-[0.2188rem] text-[0.6875rem] leading-none text-white">
          {ended ? tt("已結束") : tt("進行中")}
        </div>
      </div>

      <div className="mt-[1.125rem] flex items-center justify-between gap-[0.9375rem]">
        {countdownItems.map((item) => (
          <div
            key={item.key}
            className="flex-1 rounded-[0.3125rem] border border-[#c77892] bg-[rgba(30,0,49,0.45)] p-[0.375rem]"
          >
            <div className="text-center text-[1.3125rem] font-extrabold leading-none text-[#e84773]">{item.value}</div>
            <div className="mt-[0.1875rem] text-center text-[0.6875rem] font-medium leading-none text-white">{item.unit}</div>
          </div>
        ))}
      </div>

      <div className="mx-1 mt-[1.4063rem] text-center text-white">
        <h3
          className="text-[1.3125rem] font-extrabold leading-[1.35]"
          style={{ textShadow: "0 0.0938rem 0.0625rem #5A02C5" }}
        >
          {tt("KTB · 馬蹄鏈創世節點招募")}
        </h3>
        <div
          className="mt-1 text-[1.0625rem] font-bold leading-[1.4] text-[#49e8ff]"
          style={{ textShadow: "0 0.1875rem 0.125rem #005CFF" }}
        >
          <span
            className="text-[1.3125rem] font-extrabold text-white"
            style={{ textShadow: "0 0.0938rem 0.0625rem #5A02C5" }}
          >
            {tt("共建")}
          </span>{" "}
          {tt("Web3 生態，鎖定永久分潤權")}
        </div>

        <div
          className="my-[0.625rem] flex items-center gap-[0.1563rem] px-[0.1563rem] py-[0.3125rem]"
          style={cardBg("/static/ktb/52.webp")}
        >
          <div className="flex h-[1.875rem] w-[1.875rem] shrink-0 items-center justify-center text-[#65efff]">
            <GemIcon className="h-[1.4375rem] w-[1.4375rem]" />
          </div>
          <div className="flex-1 text-left text-[0.5625rem] font-bold leading-[1.45] text-white">
            {tt("6大基金會聯合發行，已有36億美元的實體資產作爲運營儲備，42億美金作爲托底儲備,托底價格是0.5美金")}
          </div>
        </div>

        <div
          className="mt-[0.125rem] flex items-center justify-center gap-[0.375rem] whitespace-nowrap px-[1.5625rem] text-[1.0313rem] font-bold leading-[1.35] text-white"
          style={cardBg("/static/ktb/54.webp")}
        >
          <span style={{ textShadow: "0 0.25rem 0.25rem #4b00ff" }}>{tt("全球僅")}</span>
          <span
            className="text-[1.9375rem] font-black leading-[1.35] text-[#ffd84d]"
            style={{ textShadow: "0.125rem 0.375rem 0.5625rem #AC084A" }}
          >
            300
          </span>
          <span style={{ textShadow: "0 0.25rem 0.25rem #4b00ff" }}>{tt("個創世節點名額")}</span>
        </div>

        <div
          className="mt-3 flex items-center gap-[0.1563rem] px-[0.1563rem] py-[0.3125rem]"
          style={cardBg("/static/ktb/52.webp")}
        >
          <div className="flex h-[1.875rem] w-[1.875rem] shrink-0 items-center justify-center text-[#65efff]">
            <ShieldIcon className="h-[1.4375rem] w-[1.4375rem]" />
          </div>
          <div className="flex-1 text-left text-[0.7188rem] font-bold leading-[1.5] text-white">
            {tt("準入條件:前 300 累計達標 5 萬 U 地址，先到先得")}
          </div>
        </div>
      </div>
    </section>
  );
}

interface TokenHolder {
  rank: number;
  address: string;
  balance: string;
}

interface HolderDisplayRow {
  rank: number;
  address: string;
  amount: string;
}

const placeholderHolders: HolderDisplayRow[] = Array.from({ length: 7 }, (_, index) => ({
  rank: index + 1,
  address: "--",
  amount: "--",
}));

function truncateHolderAddress(address: string) {
  return address.length > 10 ? `${address.slice(0, 6)}...${address.slice(-4)}` : address;
}

function formatKtbAmount(rawWei: string) {
  try {
    const value = BigInt(rawWei);
    if (value < 0n) return "--";
    // KTB has 18 decimals. Convert to integer cents with half-up rounding so
    // uint256 amounts never pass through lossy JavaScript floating point.
    const subCentUnit = 10n ** 16n;
    const cents = (value + subCentUnit / 2n) / subCentUnit;
    const integer = cents / 100n;
    const decimals = (cents % 100n).toString().padStart(2, "0");
    const integerWithCommas = integer.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${integerWithCommas}.${decimals}`;
  } catch {
    return "--";
  }
}

const rankStyles = [
  "bg-[linear-gradient(135deg,#ffd84d_0%,#ffa12f_100%)] text-[#2a0b4e]",
  "bg-[linear-gradient(135deg,#e6ecff_0%,#9aa8d8_100%)] text-[#2a0b4e]",
  "bg-[linear-gradient(135deg,#f0a76b_0%,#c96b2e_100%)] text-[#2a0b4e]",
];

function HolderRow({ holder }: { holder: HolderDisplayRow }) {
  const medalClass = holder.rank <= 3 ? rankStyles[holder.rank - 1] : "bg-[rgba(84,58,227,0.35)] text-[#c4caec]";

  return (
    <div className="flex items-center border-b border-[rgba(84,58,227,0.35)] py-[0.4375rem] pl-[0.125rem] pr-[0.3125rem] text-xs text-white last:border-b-0">
      <div className={`flex h-[1.0625rem] w-[1.0625rem] shrink-0 items-center justify-center rounded-full text-[0.625rem] font-bold leading-none ${medalClass}`}>
        {holder.rank}
      </div>
      <div className="ml-2 flex-1 tracking-[0.0156rem] text-[#c4caec]">{holder.address}</div>
      <div className="ml-2 whitespace-nowrap font-bold tabular-nums text-white">
        {holder.amount}
        <span className="ml-[0.1875rem] text-[0.625rem] font-normal text-[#8f88d8]">KTB</span>
      </div>
    </div>
  );
}

function TopHoldersCard() {
  const tt = useUiText();
  const [holders, setHolders] = useState<TokenHolder[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadHolders() {
      try {
        const response = await fetch("/api/token/holders", { cache: "no-store" });
        if (!response.ok) throw new Error(`holder request failed: ${response.status}`);
        const payload = await response.json() as unknown;
        if (!Array.isArray(payload)) return;
        const rows = (payload as TokenHolder[]).filter((row) => (
          typeof row?.rank === "number" &&
          typeof row?.address === "string" &&
          typeof row?.balance === "string"
        ));
        if (!cancelled) {
          setHolders(rows);
          setLoaded(true);
        }
      } catch {
        // Keep the last successful snapshot; initial load/failure stays as placeholder rows.
      }
    }

    void loadHolders();
    const timer = window.setInterval(() => {
      void loadHolders();
    }, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const empty = loaded && holders.length === 0;
  const rows: HolderDisplayRow[] = holders.length
    ? holders.map((holder) => ({
      rank: holder.rank,
      address: truncateHolderAddress(holder.address),
      amount: formatKtbAmount(holder.balance),
    }))
    : placeholderHolders;

  return (
    <section className="relative mt-5 rounded-[0.875rem] pb-[1.125rem] pl-[0.8125rem] pr-[0.625rem] pt-[1.1563rem]" style={cardBg("/static/ktb/49.webp")}>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-[0.4375rem] text-base leading-none text-white">
          <TrophyIcon className="h-[1rem] w-[1.0625rem] text-[#ffd84d]" />
          {tt("持幣前十")}
        </h2>
      </div>
      <div className="mt-[0.625rem]">
        {empty ? (
          <div className="py-[1.5rem] text-center text-xs text-[#c4caec]">{tt("暫無數據")}</div>
        ) : (
          rows.map((holder) => (
            <HolderRow key={holder.rank} holder={holder} />
          ))
        )}
      </div>
      <div className="mt-2 h-[0.0313rem] w-full max-w-[19.9375rem] rounded bg-[#3d2477]" />
    </section>
  );
}

const partnerRows = [
  {
    reverse: false,
    items: [
      { icon: 1, name: "SHIBA INU" },
      { icon: 2, name: "Dash" },
      { icon: 3, name: "Monero" },
      { icon: 4, name: "Bitcoin" },
    ],
  },
  {
    reverse: true,
    items: [
      { icon: 5, name: "Robinhood" },
      { icon: 6, name: "Coinbase" },
      { icon: 7, name: "Binance" },
      { icon: 8, name: "Crypto" },
    ],
  },
  {
    reverse: false,
    items: [
      { icon: 9, name: "Kraken" },
      { icon: 10, name: "Revolut" },
      { icon: 11, name: "Upbit" },
      { icon: 12, name: "Uniswap" },
    ],
  },
];

function PartnerMarqueeRow({ reverse, items }: { reverse: boolean; items: { icon: number; name: string }[] }) {
  const repeated = [...items, ...items];

  return (
    <div className="home-partner-wall" data-direction={reverse ? "reverse" : undefined}>
      <div className="home-partner-track">
        {repeated.map((item, index) => (
          <div key={`${item.icon}-${index}`} className="home-partner-item">
            <img
              src={`/static/common/loop_icon/${item.icon}.png`}
              alt=""
              draggable={false}
              className="mr-[0.3125rem] h-[1.375rem] w-[1.375rem] shrink-0 object-contain"
            />
            <span>{item.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PartnersSection() {
  const tt = useUiText();

  return (
    <>
      <style>{`
        .home-partner-wall {
          margin: 0.9375rem auto;
          height: 2.0313rem;
          width: 100%;
          overflow: hidden;
          position: relative;
          -webkit-mask-image: linear-gradient(90deg, rgba(0,0,0,0), #000 10%, #000 90%, rgba(0,0,0,0));
          mask-image: linear-gradient(90deg, rgba(0,0,0,0), #000 10%, #000 90%, rgba(0,0,0,0));
        }
        .home-partner-track {
          display: flex;
          width: max-content;
          animation: home-partner-scroll-left 65s linear infinite;
          will-change: transform;
        }
        .home-partner-wall[data-direction="reverse"] .home-partner-track {
          animation-name: home-partner-scroll-right;
        }
        .home-partner-item {
          display: flex;
          align-items: center;
          flex-shrink: 0;
          white-space: nowrap;
          border-radius: 0.9375rem;
          padding: 0.2813rem 0.3125rem;
          margin-right: 0.7813rem;
          color: #fff;
          font-size: 0.6875rem;
          line-height: 1;
          background: transparent;
        }
        @keyframes home-partner-scroll-left {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        @keyframes home-partner-scroll-right {
          from { transform: translateX(-50%); }
          to { transform: translateX(0); }
        }
      `}</style>
      <div className="mt-5 flex items-center justify-center gap-[0.375rem] text-base font-medium text-white">
        <div className="h-px w-[4.0625rem] bg-[linear-gradient(90deg,rgba(6,9,66,0)_0%,#9443ff_100%)] opacity-70" />
        {tt("合作機構")}
        <div className="h-px w-[4.0625rem] bg-[linear-gradient(270deg,rgba(6,9,66,0)_0%,#9443ff_100%)] opacity-70" />
      </div>
      <div>
        {partnerRows.map((row, index) => (
          <PartnerMarqueeRow key={index} reverse={row.reverse} items={row.items} />
        ))}
      </div>
    </>
  );
}

export default function HomeLowerSections() {
  return (
    <>
      <GlobalCardApply />
      <GenesisCountdownCard />
      <TopHoldersCard />
      <PartnersSection />
      <div className="h-[0.9375rem]" />
    </>
  );
}
