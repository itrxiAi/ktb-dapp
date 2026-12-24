'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useLocale } from 'next-intl';
import { useAppKit, useAppKitAccount } from '@reown/appkit/react';
import { useChainId, useSignMessage, useSwitchChain, useWriteContract } from 'wagmi';
import { waitForTransactionReceipt } from '@wagmi/core';
import { isAddress, parseUnits } from 'viem';
import { ACTIVE_CHAIN_ID, USDT_DECIMALS } from '@/lib/active-chain';
import { config } from '@/config/wagmi';
import { erc20Abi } from '@/lib/abis';
import { NODE_CLAIM, NODE_PAYMENT_DEFAULT_CONFIRMATIONS, NODE_SUBSCRIBE, POLYGON_USDT_DECIMALS, ZERO_ADDRESS } from '@/constants';
import { generateOperationHash } from '@/utils/operation';
import { useUiText } from '@/utils/use-ui-text';
import { postWithRetry } from '@/utils/stake-client';

interface NodePhaseConfig {
  phase: number;
  startDay: number;
  endDay: number;
  discount180: number | string;
  discount360: number | string;
}

interface NodeSubscription {
  id: number;
  period_days: number;
  invest_usdt: number | string;
  total_value_usdt: number | string;
  daily_release: number | string;
  released_usdt: number | string;
  status: string;
  start_at: string;
  created_at: string;
}

interface NodeReleaseLog {
  id: number;
  subscription_id: number;
  release_usdt: number | string;
  token_price: number | string;
  release_token: number | string;
  executed_at: string;
}

interface NodePhaseSummary {
  phase: number;
  investUsdt: number | string;
  totalValueUsdt: number | string;
  todayReleasedToken: number | string;
  claimableToken: number | string;
}

interface NodeOverview {
  collectionWallet: string;
  usdtTokenAddress?: string;
  phases: NodePhaseConfig[];
  saleStartAt: string | null;
  qualifiedCount: number;
  capacity: number;
  thresholdUsdt: number | string;
  subscriptions?: NodeSubscription[];
  releaseLogs?: NodeReleaseLog[];
  phaseSummaries?: NodePhaseSummary[];
  genesis: {
    qualified: boolean;
    rank: number | null;
    shares: number | null;
    accumulated: number | string;
  } | null;
}

type UiTextTranslator = ReturnType<typeof useUiText>;

const CN_NUMBERS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const CORE_BENEFIT_PERCENT_TOKEN = '__CORE_BENEFIT_PERCENT__';

function phaseLabel(phase: number, tt: UiTextTranslator, useChineseNumerals: boolean) {
  return tt('第{phase}階段', {
    phase: useChineseNumerals ? (CN_NUMBERS[phase] ?? phase) : phase,
  });
}

function formatDiscount(discount: number, tt: UiTextTranslator) {
  return tt('{value}折', {
    value: (discount * 10).toFixed(1),
    percent: (discount * 100).toFixed(0),
    off: (100 - discount * 100).toFixed(0),
  });
}

function formatUsdt(value: number) {
  if (!Number.isFinite(value)) return '--';
  return String(parseFloat(value.toFixed(6)));
}

// 阶段卡片数值：截断保留两位小数（不四舍五入）
function formatTrunc2(value: number) {
  if (!Number.isFinite(value)) return '--';
  return (Math.floor(value * 100) / 100).toFixed(2);
}

function subscriptionCap(subscription: NodeSubscription) {
  const totalValue = Number(subscription.total_value_usdt) || 0;
  const daily = Number(subscription.daily_release) || 0;
  return Math.max(totalValue, daily * subscription.period_days);
}

function formatReleaseDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatCountdown(ms: number, tt: UiTextTranslator) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const hhmmss = [hours, minutes, seconds].map((item) => String(item).padStart(2, '0')).join(':');
  return days > 0 ? tt('{days}天 {time}', { days, time: hhmmss }) : hhmmss;
}

const cardBg = (path: string): CSSProperties => ({
  backgroundImage: `url('${path}')`,
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
  backgroundSize: '100% 100%',
});

function CrownBadge() {
  return (
    <svg viewBox="0 0 58 58" className="h-[3.5625rem] w-[3.5625rem] shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="node-crown-ring" x1="5" y1="5" x2="53" y2="53" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#42e8ff" />
          <stop offset="0.45" stopColor="#7048ff" />
          <stop offset="1" stopColor="#d94dff" />
        </linearGradient>
        <linearGradient id="node-crown-fill" x1="16" y1="17" x2="43" y2="43" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ff7bc8" />
          <stop offset="0.5" stopColor="#bd55ff" />
          <stop offset="1" stopColor="#5c5fdb" />
        </linearGradient>
      </defs>
      <circle cx="29" cy="29" r="26.5" fill="#17083d" stroke="url(#node-crown-ring)" strokeWidth="2.5" />
      <circle cx="29" cy="29" r="22" fill="none" stroke="#5b3bc8" strokeOpacity="0.55" strokeWidth="1" />
      <path
        d="M15 36.5 17.2 22.8l7.2 7.2L29 18.7l4.6 11.3 7.2-7.2L43 36.5H15Z"
        fill="url(#node-crown-fill)"
      />
      <path d="M18 38h22l-1.3 3.2H19.2L18 38Z" fill="#cf64fa" />
      <path d="M29 30.2 32.4 33 29 36l-3.4-3 3.4-2.8Z" fill="#fff" fillOpacity="0.92" />
    </svg>
  );
}

function FlameIcon() {
  return (
    <svg viewBox="0 0 12 14" className="h-[0.8125rem] w-[0.6875rem] shrink-0" aria-hidden="true">
      <path
        d="M6.2.7C7.4 2.5 8.7 3.8 9.6 5.2c1 1.6 1.5 3 1.2 4.6-.4 2.1-2.1 3.7-4.5 3.7-2.7 0-4.9-1.9-4.9-4.5 0-1.5.7-2.7 1.6-3.9.5-.7 1.2-1.5 1.8-2.3C5.4 2 5.9 1.3 6.2.7Z"
        fill="#ff617d"
      />
      <path
        d="M6.1 5.2c.8 1.1 1.8 2.1 2.1 3.3.3 1.4-.7 2.8-2.1 2.8-1.3 0-2.3-1-2.3-2.2 0-.9.5-1.6 1-2.3.4-.5.8-1 1.3-1.6Z"
        fill="#ff9d74"
      />
    </svg>
  );
}

function PeopleIcon() {
  return (
    <img
      src="/assets/39-YdebNrjC.png"
      alt=""
      draggable={false}
      className="h-[2.0938rem] w-[2.2188rem] shrink-0"
    />
  );
}

function CoinsIcon() {
  return (
    <img
      src="/assets/40-B2n2XLPw.png"
      alt=""
      draggable={false}
      className="h-[2.0938rem] w-[2.2188rem] shrink-0"
    />
  );
}

function ProgressIcon() {
  return (
    <svg viewBox="0 0 15 15" className="h-[0.875rem] w-[0.875rem] shrink-0" aria-hidden="true">
      <circle cx="7.5" cy="7.5" r="6.2" fill="#271061" stroke="#b58cff" strokeWidth="1.6" />
      <path d="M7.5 1.3a6.2 6.2 0 0 1 0 12.4V1.3Z" fill="#b678ff" />
    </svg>
  );
}

function DiscountIcon() {
  return (
    <svg viewBox="0 0 16 15" className="h-[0.875rem] w-[0.9375rem] shrink-0" aria-hidden="true">
      <path d="M2 1.5h12v4.2l-2 1.8 2 1.8v4.2H2V9.3l2-1.8-2-1.8V1.5Z" fill="#c86bff" />
      <circle cx="5.4" cy="5" r="1.3" fill="#211040" />
      <circle cx="10.6" cy="10" r="1.3" fill="#211040" />
      <path d="m10.8 3.6-5.6 7.7" stroke="#211040" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg viewBox="0 0 17 17" className="h-[0.9375rem] w-[0.9375rem] shrink-0" aria-hidden="true">
      <path d="M1.2 2h2.2l1 2.2h11.5l-1.8 7H5.4L3.7 4H1.2V2Z" fill="#e46eff" />
      <path d="M5.2 6h8.9l-.9 3.5H6L5.2 6Z" fill="#28104f" fillOpacity="0.28" />
      <circle cx="6.8" cy="14" r="1.5" fill="#e46eff" />
      <circle cx="12.4" cy="14" r="1.5" fill="#e46eff" />
    </svg>
  );
}

function CoreGemIcon() {
  return (
    <svg viewBox="0 0 58 64" className="h-[3.9375rem] w-[3.625rem] shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="node-gem-ring" x1="4" y1="5" x2="54" y2="59" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#54ecff" />
          <stop offset="0.5" stopColor="#7b4dff" />
          <stop offset="1" stopColor="#f152ff" />
        </linearGradient>
        <linearGradient id="node-gem-fill" x1="15" y1="11" x2="43" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8af5ff" />
          <stop offset="0.45" stopColor="#9b52ff" />
          <stop offset="1" stopColor="#401589" />
        </linearGradient>
      </defs>
      <path d="M29 3 52 16v32L29 61 6 48V16L29 3Z" fill="#16083a" stroke="url(#node-gem-ring)" strokeWidth="2" />
      <path d="M29 12 42 22 37 48H21L16 22 29 12Z" fill="url(#node-gem-fill)" />
      <path d="M29 12v36M16 22h26M21 48l8-26 8 26" stroke="#c9fbff" strokeOpacity="0.45" strokeWidth="1" />
      <path d="M20 22 29 12l4 10H20Z" fill="#e7ffff" fillOpacity="0.35" />
    </svg>
  );
}

function SmallCrestIcon() {
  return (
    <svg viewBox="0 0 16 14" className="h-[0.8125rem] w-[0.9375rem] shrink-0" aria-hidden="true">
      <path d="m2 11 1.3-8L8 7l4.7-4L14 11H2Z" fill="#fff" />
      <path d="M4 12h8l-.7 1.5H4.7L4 12Z" fill="#fff" fillOpacity="0.85" />
    </svg>
  );
}

function ReleaseTitleIcon() {
  return (
    <svg viewBox="0 0 27 22" className="h-[1.375rem] w-[1.6875rem] shrink-0" aria-hidden="true">
      <path d="M4 3h15l4 4v12H4V3Z" fill="#281064" stroke="#a875ff" strokeWidth="1.5" />
      <path d="M19 3v5h4" fill="none" stroke="#a875ff" strokeWidth="1.5" />
      <path d="M8 10h8M8 13.5h10" stroke="#69f2ff" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M7 6.5h5" stroke="#e36dff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ReleaseClockIcon() {
  return (
    <svg viewBox="0 0 34 34" className="h-[2.0625rem] w-[2.0625rem] shrink-0" aria-hidden="true">
      <circle cx="17" cy="17" r="15" fill="#1b0b4c" stroke="#55e6ff" strokeWidth="1.7" />
      <circle cx="17" cy="17" r="11" fill="#241064" stroke="#8a52ff" strokeWidth="1.4" />
      <path d="M17 9v8l6 4" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M25.5 5.5 29 2M4.5 28.5 8 25" stroke="#e567ff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function NodeInfoCard({
  icon,
  title,
  description,
  className = '',
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <div className={`px-[0.625rem] py-3 ${className}`} style={cardBg('/static/ktb/38.webp')}>
      <div className="flex items-center">
        {icon}
        <div className="ml-[0.4375rem] min-w-0">
          <div className="text-[0.875rem] font-extrabold leading-normal text-white">{title}</div>
          <div className="mt-[0.1875rem] text-[0.6875rem] font-medium leading-normal text-white">{description}</div>
        </div>
      </div>
    </div>
  );
}

export default function NodePage() {
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState<180 | 360>(180);
  const [visibleSections, setVisibleSections] = useState<Record<string, boolean>>({});
  const [overview, setOverview] = useState<NodeOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  // now 初始为 0，挂载后才启动计时，避免 SSR/水合时间不一致导致 hydration mismatch
  const [now, setNow] = useState(0);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const tt = useUiText();
  const locale = useLocale();
  const useChineseNumerals = locale.startsWith('zh');

  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const chainId = useChainId();
  const { mutateAsync: switchChainAsync } = useSwitchChain();
  const { mutateAsync: writeContractAsync } = useWriteContract();
  const { signMessageAsync } = useSignMessage();

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const url = address ? `/api/node/overview?address=${address}` : '/api/node/overview';
      const response = await fetch(url);
      const result = await response.json();
      if (response.ok && result?.data) setOverview(result.data as NodeOverview);
    } catch (error) {
      console.error('Failed to load node overview:', error);
    } finally {
      setOverviewLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const sortedPhases = useMemo(
    () => [...(overview?.phases ?? [])].sort((a, b) => a.startDay - b.startDay),
    [overview],
  );

  const phaseState = useMemo<{ phase: NodePhaseConfig | null; ended: boolean; notStarted: boolean }>(() => {
    if (!sortedPhases.length) return { phase: null, ended: false, notStarted: false };
    const startMs = overview?.saleStartAt ? new Date(overview.saleStartAt).getTime() : Number.NaN;
    if (!Number.isFinite(startMs)) return { phase: sortedPhases[0], ended: false, notStarted: false };
    const day = Math.floor((now - startMs) / 86_400_000);
    if (day < 0) return { phase: sortedPhases[0], ended: false, notStarted: true };
    const current = sortedPhases.find((item) => day >= item.startDay && day < item.endDay);
    if (!current) return { phase: null, ended: true, notStarted: false };
    return { phase: current, ended: false, notStarted: false };
  }, [sortedPhases, overview, now]);

  const countdownText = useMemo(() => {
    if (phaseState.ended) return tt('已結束');
    if (!now || !overview?.saleStartAt || !phaseState.phase) return '--:--:--';
    const startMs = new Date(overview.saleStartAt).getTime();
    if (!Number.isFinite(startMs)) return '--:--:--';
    const targetMs = phaseState.notStarted
      ? startMs
      : startMs + phaseState.phase.endDay * 86_400_000;
    return formatCountdown(targetMs - now, tt);
  }, [phaseState, overview, now, tt]);

  const discount180 = phaseState.phase ? Number(phaseState.phase.discount180) : null;
  const discount360 = phaseState.phase ? Number(phaseState.phase.discount360) : null;
  const activeDiscount = period === 180 ? discount180 : discount360;

  const parsedAmount = Number(amount);
  const amountValid = amount.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0;
  const totalValue = amountValid && activeDiscount ? parsedAmount / activeDiscount : null;
  const dailyRelease = totalValue != null ? totalValue / period : null;

  const genesis = overview?.genesis ?? null;
  const subscriptions = overview?.subscriptions ?? [];
  const releaseLogs = overview?.releaseLogs ?? [];
  const accumulated = Number(genesis?.accumulated ?? 0) || 0;
  const threshold = Number(overview?.thresholdUsdt ?? 0) || 0;
  const progressPercent = threshold > 0 ? Math.min(100, (accumulated / threshold) * 100) : 0;
  const coreBenefitCopy = tt('永久享有KTB賣稅{percent}手續費池分紅，生態持續發展，分紅持續釋放。', {
    percent: CORE_BENEFIT_PERCENT_TOKEN,
  });
  const [coreBenefitBefore, ...coreBenefitRest] = coreBenefitCopy.split(CORE_BENEFIT_PERCENT_TOKEN);
  const coreBenefitAfter = coreBenefitRest.join(CORE_BENEFIT_PERCENT_TOKEN);

  const [claimPendingPhase, setClaimPendingPhase] = useState<number | null>(null);
  const phaseSummaries = useMemo(() => overview?.phaseSummaries ?? [], [overview]);

  const handleClaim = async (phase: number) => {
    setErrorMessage('');
    setSuccessMessage('');
    if (!isConnected || !address) {
      setErrorMessage(tt('請先連接錢包，連接後請重試'));
      void open();
      return;
    }
    setClaimPendingPhase(phase);
    try {
      const timestamp = Date.now();
      const message = await generateOperationHash({
        operationType: NODE_CLAIM,
        amount: 0,
        tokenType: 'KTB',
        walletAddress: address,
        description: `phase${phase}`,
        timestamp,
      });
      const signature = await signMessageAsync({ message });
      const result = await postWithRetry('/api/node/claim', {
        address,
        phase,
        timestamp,
        signature,
      });
      if (!result.ok) throw new Error(result.error || tt('領取提交失敗，請重試'));
      const claimed = Number((result.data as { claimedToken?: unknown } | undefined)?.claimedToken) || 0;
      setSuccessMessage(tt('領取成功！實際領取 {amount} KTB', { amount: formatUsdt(claimed) }));
      void fetchOverview();
    } catch (error) {
      const rawError = error instanceof Error ? error.message : String(error);
      if (/reject|denied|cancel|user disapproved/i.test(rawError)) {
        setErrorMessage(tt('您已取消操作'));
      } else {
        setErrorMessage(rawError);
      }
    } finally {
      setClaimPendingPhase(null);
    }
  };

  const handleSubscribe = async () => {
    setErrorMessage('');
    setSuccessMessage('');

    const trimmed = amount.trim();
    if (!/^\d+(\.\d{1,6})?$/.test(trimmed) || Number(trimmed) <= 0) {
      setErrorMessage('請輸入有效的認購金額（最多6位小數）');
      return;
    }
    if (!isConnected || !address) {
      setErrorMessage('請先連接錢包，連接後請重試');
      void open();
      return;
    }
    if (phaseState.ended) {
      setErrorMessage('認購已結束');
      return;
    }
    if (phaseState.notStarted || !overview?.saleStartAt) {
      setErrorMessage('認購尚未開始');
      return;
    }
    if (!phaseState.phase) {
      setErrorMessage('節點認購配置未就緒，請稍後重試');
      return;
    }
    const collectionWallet = overview?.collectionWallet;
    const usdtTokenAddress = overview?.usdtTokenAddress;
    if (
      !collectionWallet ||
      !isAddress(collectionWallet) ||
      collectionWallet.toLowerCase() === ZERO_ADDRESS ||
      !usdtTokenAddress ||
      !isAddress(usdtTokenAddress) ||
      usdtTokenAddress.toLowerCase() === ZERO_ADDRESS
    ) {
      setErrorMessage('節點認購配置未就緒，請稍後重試');
      return;
    }

    setPending(true);
    try {
      const userResponse = await fetch(`/api/user/info?address=${address}`);
      const userInfo = await userResponse.json().catch(() => null);
      if (!userResponse.ok || !userInfo?.address) {
        throw new Error('請先完成錢包登錄後再認購');
      }

      if (chainId !== ACTIVE_CHAIN_ID) {
        try {
          await switchChainAsync({ chainId: ACTIVE_CHAIN_ID });
        } catch {
          throw new Error('請切換到 Polygon 網絡後重試');
        }
      }

      const txHash = await writeContractAsync({
        address: usdtTokenAddress as `0x${string}`,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [collectionWallet as `0x${string}`, parseUnits(trimmed, USDT_DECIMALS)],
      });

      const receipt = await waitForTransactionReceipt(config, {
        hash: txHash,
        confirmations: NODE_PAYMENT_DEFAULT_CONFIRMATIONS,
      });
      if (receipt.status !== 'success') throw new Error('鏈上轉賬失敗，請重試');

      const timestamp = Date.now();
      const normalizedTxHash = txHash.toLowerCase();
      const message = await generateOperationHash({
        operationType: NODE_SUBSCRIBE,
        amount: Number(trimmed),
        tokenType: 'USDT',
        walletAddress: address,
        description: `${normalizedTxHash}|${period}`,
        timestamp,
      });
      const signature = await signMessageAsync({ message });

      const payload = {
        address,
        txHash: normalizedTxHash,
        amount: Number(trimmed),
        periodDays: period,
        timestamp,
        signature,
      };
      let subscribed = false;
      let lastError = tt('認購失敗，請重試');
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await fetch('/api/node/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok) {
          subscribed = true;
          break;
        }
        lastError = result?.error || lastError;
        const retryable = /confirmations|missing or failed/i.test(lastError);
        if (!retryable || attempt === 2) break;
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      if (!subscribed) throw new Error(lastError);

      setSuccessMessage('認購成功！');
      setAmount('');
      void fetchOverview();
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      if (/reject|denied|cancel/i.test(raw)) {
        setErrorMessage('您已取消操作');
      } else {
        setErrorMessage(raw.length > 120 ? `${raw.slice(0, 120)}…` : raw);
      }
    } finally {
      setPending(false);
    }
  };

  useEffect(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-node-reveal]'));
    if (!('IntersectionObserver' in window)) {
      setVisibleSections(Object.fromEntries(elements.map((element) => [element.dataset.nodeReveal || '', true])));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const key = (entry.target as HTMLElement).dataset.nodeReveal;
          if (!key) return;
          setVisibleSections((current) => (current[key] ? current : { ...current, [key]: true }));
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.08 },
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const revealClass = (key: string, direction: 'left' | 'right') =>
    `transition-all duration-700 ease-out will-change-transform ${
      visibleSections[key] ? 'translate-x-0 opacity-100' : `${direction === 'left' ? '-translate-x-8' : 'translate-x-8'} opacity-0`
    }`;

  return (
    <div
      className="mx-auto min-h-screen w-full max-w-[26.875rem] overflow-hidden text-white"
      style={{
        backgroundImage: "url('/static/ktb/1.webp')",
        backgroundPosition: 'center top',
        backgroundRepeat: 'no-repeat',
        backgroundSize: 'cover',
      }}
    >
      <div className="px-[0.9375rem] pb-0 pt-[0.9375rem]">
        <section className="relative overflow-hidden rounded-[0.875rem]" style={cardBg('/static/ktb/19.webp')}>
          <div className="relative z-[2] px-[0.9375rem] pb-4 pt-[0.875rem]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <CrownBadge />
                <div className="min-w-0">
                  <h1 className="text-[0.8438rem] font-extrabold leading-normal tracking-[0.01em] text-white">
                    {tt('全球300創世節點')}
                  </h1>
                  <p className="mt-[0.25rem] text-[0.6875rem] font-medium leading-normal text-white">{tt('享受賣稅3%分紅')}</p>
                </div>
              </div>
              <div className="shrink-0 rounded-[0.75rem] bg-[#521b92ad] px-2 py-[0.1875rem] text-[0.625rem] leading-normal text-white">
                {genesis?.qualified
                  ? genesis.rank
                    ? tt('已達標・第{rank}名', { rank: genesis.rank })
                    : tt('已達標')
                  : tt('未達標')}
              </div>
            </div>

            <div className="mt-[0.625rem] flex items-center gap-[0.4375rem] text-[0.6875rem] font-medium leading-normal text-white">
              <FlameIcon />
              <span>{tt('創世節點火熱認購中')}</span>
              <FlameIcon />
            </div>
            <div className="mt-[0.625rem] flex items-center gap-[0.4375rem] text-[0.6875rem] font-medium leading-normal text-white">
              <FlameIcon />
              <span className="min-w-0">{tt('獲取創世節點，享受手續費，永久分紅，先到先得')}</span>
              <FlameIcon />
            </div>

            <NodeInfoCard
              className="mt-[0.8125rem]"
              icon={<PeopleIcon />}
              title={tt('節點資格：')}
              description={tt('前300個累計投入滿5萬U的地址')}
            />
            <NodeInfoCard
              className="mt-[0.625rem]"
              icon={<CoinsIcon />}
              title={tt('節點專屬權益：')}
              description={tt('永久性分取銷售稅6%中的3%作為分紅')}
            />

            <div className="mt-[0.8125rem] px-[0.625rem] pb-[0.5rem] pt-[0.8125rem]" style={cardBg('/static/ktb/17.webp')}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-[0.375rem] text-[0.8125rem] leading-normal text-white">
                  <ProgressIcon />
                  <span>{tt('創世節點進度')}</span>
                </div>
                <div className="text-[0.8125rem] leading-normal text-white">
                  {formatUsdt(accumulated)}/{threshold ? formatUsdt(threshold) : '--'}
                </div>
              </div>
              <div className="mt-2 h-[0.5625rem] overflow-hidden rounded-[0.3125rem] border border-[#360a94] bg-[#160657]">
                <div
                  className="h-full rounded-[0.3125rem] transition-[width] duration-500"
                  style={{
                    width: `${progressPercent}%`,
                    background: 'linear-gradient(90deg,#4c21de 0%,#d45cf7 50.62%,#f783ef 100%)',
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {phaseSummaries.map((summary) => {
          const claimable = Number(summary.claimableToken) || 0;
          const claiming = claimPendingPhase === summary.phase;
          return (
            <section key={summary.phase} className="mt-[1.125rem] px-[0.75rem] pb-[1rem] pt-[1.1875rem]" style={cardBg('/static/ktb/19.webp')}>
              <div className="flex items-center justify-between gap-2 px-[0.125rem]">
                <div className="flex items-center gap-[0.375rem]">
                  <ProgressIcon />
                  <h2 className="text-[1rem] font-medium leading-normal text-white">
                    {phaseLabel(summary.phase, tt, useChineseNumerals)}
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={claiming || claimable <= 0}
                  onClick={() => void handleClaim(summary.phase)}
                  className="rounded-[0.75rem] border border-[#b536f2] bg-[#5213a3] px-[0.75rem] py-[0.3125rem] text-[0.6875rem] font-bold leading-normal text-white transition-opacity disabled:opacity-40"
                >
                  {claiming ? tt('領取中…') : tt('一鍵領取')}
                </button>
              </div>
              <div className="mt-[0.5625rem] grid grid-cols-2 gap-[0.5rem]">
                <div className="px-[0.75rem] py-[0.5rem]" style={cardBg('/static/ktb/21.webp')}>
                  <div className="text-[0.6875rem] leading-normal text-white/80">{tt('當前已認購')}</div>
                  <div className="mt-[0.25rem] text-[0.9375rem] font-bold leading-normal text-[#33f5ee]">
                    {formatTrunc2(Number(summary.investUsdt) || 0)}
                  </div>
                </div>
                <div className="px-[0.75rem] py-[0.5rem]" style={cardBg('/static/ktb/21.webp')}>
                  <div className="text-[0.6875rem] leading-normal text-white/80">{tt('預計總釋放')}</div>
                  <div className="mt-[0.25rem] text-[0.9375rem] font-bold leading-normal text-[#33f5ee]">
                    {formatTrunc2(Number(summary.totalValueUsdt) || 0)}
                  </div>
                </div>
                <div className="px-[0.75rem] py-[0.5rem]" style={cardBg('/static/ktb/21.webp')}>
                  <div className="text-[0.6875rem] leading-normal text-white/80">{tt('今日釋放代幣')}</div>
                  <div className="mt-[0.25rem] text-[0.9375rem] font-bold leading-normal text-[#33f5ee]">
                    {formatTrunc2(Number(summary.todayReleasedToken) || 0)}
                  </div>
                </div>
                <div className="px-[0.75rem] py-[0.5rem]" style={cardBg('/static/ktb/21.webp')}>
                  <div className="text-[0.6875rem] leading-normal text-white/80">{tt('可領取釋放代幣')}</div>
                  <div className="mt-[0.25rem] text-[0.9375rem] font-bold leading-normal text-[#33f5ee]">
                    {formatTrunc2(claimable)}
                  </div>
                </div>
              </div>
            </section>
          );
        })}

        <section className="mt-[1.125rem] px-[0.75rem] pb-[1rem] pt-[1.1875rem]" style={cardBg('/static/ktb/19.webp')}>
          <div className="flex items-center justify-between gap-2 px-[0.125rem]">
            <div className="flex items-center gap-[0.375rem]">
              <DiscountIcon />
              <h2 className="text-[1rem] font-medium leading-normal text-white">{tt('階段折扣')}</h2>
            </div>
            <div className="whitespace-nowrap text-[0.6875rem] leading-normal text-white">
              {tt('下一輪倒計時： {time}', { time: countdownText })}
            </div>
          </div>

          <div className="mt-[0.5625rem] px-[0.75rem] py-[0.6875rem]" style={cardBg('/static/ktb/21.webp')}>
            <div className="flex items-center justify-between text-[0.875rem] leading-normal text-white">
              <span>{phaseState.phase ? phaseLabel(phaseState.phase.phase, tt, useChineseNumerals) : '--'}</span>
              <span className="rounded-[0.75rem] border border-[#b536f2] bg-[#5213a3] px-[0.4375rem] py-[0.1875rem] text-[0.5625rem] leading-normal text-white">
                {phaseState.ended ? tt('已結束') : phaseState.notStarted || !overview?.saleStartAt ? tt('未開始') : tt('進行中')}
              </span>
            </div>
            <div className="mt-1 flex items-stretch gap-2">
              <div className="flex-1 px-[0.8125rem] py-[0.4375rem]" style={cardBg('/static/ktb/22.webp')}>
                <div className="text-[0.8125rem] font-bold leading-normal text-white">{tt('{days}天週期', { days: 180 })}</div>
                <div className="mt-[0.25rem] text-[0.9375rem] font-bold leading-normal text-[#33f5ee]">
                  {discount180 != null ? formatDiscount(discount180, tt) : '--'}
                </div>
              </div>
              <div className="flex-1 px-[0.8125rem] py-[0.4375rem]" style={cardBg('/static/ktb/22.webp')}>
                <div className="text-[0.8125rem] font-bold leading-normal text-white">{tt('{days}天週期', { days: 360 })}</div>
                <div className="mt-[0.25rem] text-[0.9375rem] font-bold leading-normal text-[#33f5ee]">
                  {discount360 != null ? formatDiscount(discount360, tt) : '--'}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-[1.125rem] p-[0.9375rem]" style={cardBg('/static/ktb/25.webp')}>
          <div className="flex items-center gap-[0.375rem]">
            <CartIcon />
            <h2 className="text-[1rem] font-medium leading-normal text-white">{tt('認購節點代幣')}</h2>
          </div>

          <label htmlFor="node-subscribe-amount" className="mt-[0.625rem] block text-[0.6875rem] leading-normal text-white">
            {tt('認購金額（USDT）')}
          </label>
          <div className="mt-[0.3125rem] px-[0.6875rem] py-1" style={cardBg('/static/ktb/27.webp')}>
            <input
              id="node-subscribe-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              type="number"
              inputMode="decimal"
              placeholder={tt('請輸入認購金額')}
              className="h-[1.875rem] w-full appearance-none border-none bg-transparent p-0 text-[1rem] font-bold leading-[1.875rem] text-white outline-none placeholder:text-white/55 focus:ring-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </div>

          <div className="mt-[0.625rem] text-[0.6875rem] leading-normal text-white">{tt('選擇週期')}</div>
          <div className="mt-[0.3125rem] flex items-center gap-[0.5625rem] text-center">
            <button
              type="button"
              onClick={() => setPeriod(180)}
              className="h-[2.0625rem] flex-1 px-1 text-[0.875rem] font-bold leading-normal text-white"
              style={cardBg(period === 180 ? '/static/ktb/28.webp' : '/static/ktb/29.webp')}
            >
              {tt('{days}天 ({discount})', {
                days: 180,
                discount: discount180 != null ? formatDiscount(discount180, tt) : '--',
              })}
            </button>
            <button
              type="button"
              onClick={() => setPeriod(360)}
              className="h-[2.0625rem] flex-1 px-1 text-[0.875rem] font-bold leading-normal text-white"
              style={cardBg(period === 360 ? '/static/ktb/28.webp' : '/static/ktb/29.webp')}
            >
              {tt('{days}天 ({discount})', {
                days: 360,
                discount: discount360 != null ? formatDiscount(discount360, tt) : '--',
              })}
            </button>
          </div>

          <div className="mt-[0.625rem] px-[0.6875rem] py-2" style={cardBg('/static/ktb/30.webp')}>
            <div className="flex items-center justify-between gap-3 text-[0.6875rem] leading-normal text-white">
              <span>{tt('預計獲得代幣額度')}</span>
              <span>{totalValue != null ? `${formatUsdt(totalValue)} USDT` : '-- USDT'}</span>
            </div>
            <div className="mt-[0.1875rem] flex items-center justify-between gap-3 text-[0.6875rem] leading-normal text-white">
              <span>{tt('每日釋放額度')}</span>
              <span>{dailyRelease != null ? `${formatUsdt(dailyRelease)} USDT` : '-- USDT'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSubscribe()}
            disabled={pending || phaseState.ended || phaseState.notStarted || !phaseState.phase || !overview?.saleStartAt || overviewLoading}
            className="mt-[0.9375rem] flex h-[2.5rem] w-full items-center justify-center rounded-full text-[1rem] font-bold leading-none text-white disabled:cursor-not-allowed disabled:opacity-60"
            style={{
              background: 'linear-gradient(87deg,#5854cd 0%,#bb3ef9 50.71%,#8930fd 100%)',
              boxShadow: '0 0.25rem 0.6875rem 0.0625rem rgba(8,0,255,0.3)',
            }}
          >
            {pending
              ? tt('處理中…')
              : phaseState.ended
                ? tt('認購已結束')
                : phaseState.notStarted || !overview?.saleStartAt
                  ? tt('認購未開始')
                  : tt('立即認購')}
          </button>
          {errorMessage && (
            <div className="mt-[0.5rem] break-words text-center text-[0.6875rem] leading-normal text-[#ff8fa8]">
              {tt(errorMessage)}
            </div>
          )}
          {successMessage && (
            <div className="mt-[0.5rem] text-center text-[0.6875rem] leading-normal text-[#5ff2c8]">
              {tt(successMessage)}
            </div>
          )}
        </section>

        {subscriptions.length > 0 && (
          <section className="mt-[1.125rem]">
            <div className="flex items-center gap-[0.375rem] px-[0.125rem]">
              <ProgressIcon />
              <h2 className="text-[1rem] font-medium leading-normal text-white">{tt('我的認購')}</h2>
            </div>
            <div className="mt-[0.625rem] space-y-[0.625rem]">
              {subscriptions.map((subscription) => {
                const cap = subscriptionCap(subscription);
                const released = Number(subscription.released_usdt) || 0;
                const releasePercent = cap > 0 ? Math.max(0, Math.min(100, (released / cap) * 100)) : 0;
                const statusLabel =
                  subscription.status === 'RELEASING'
                    ? tt('釋放中')
                    : subscription.status === 'DONE'
                      ? tt('已完成')
                      : subscription.status;

                return (
                  <article key={subscription.id} className="px-[0.6875rem] py-[0.625rem]" style={cardBg('/static/ktb/41.webp')}>
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-[0.8125rem] font-bold leading-normal text-white">
                        {tt('{days}天週期', { days: subscription.period_days })}
                      </h3>
                      <span
                        className={`shrink-0 rounded-[0.625rem] px-[0.4375rem] py-[0.125rem] text-[0.5625rem] leading-normal text-white ${
                          subscription.status === 'DONE' ? 'bg-[#176b57]' : 'bg-[#5213a3]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <div className="mt-[0.4375rem] grid grid-cols-2 gap-x-3 gap-y-[0.25rem] text-[0.625rem] leading-normal text-white">
                      <div className="min-w-0">
                        <span>{tt('本金')}</span>
                        <span className="ml-1 font-bold">{formatUsdt(Number(subscription.invest_usdt) || 0)} USDT</span>
                      </div>
                      <div className="min-w-0">
                        <span>{tt('總額度')}</span>
                        <span className="ml-1 font-bold">{formatUsdt(Number(subscription.total_value_usdt) || 0)} USDT</span>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <span>{tt('每日釋放額度')}</span>
                        <span className="ml-1 font-bold">{formatUsdt(Number(subscription.daily_release) || 0)} USDT</span>
                      </div>
                    </div>

                    <div className="mt-[0.5625rem] flex items-center justify-between gap-2 text-[0.625rem] leading-normal text-white">
                      <span>{tt('已釋放進度')}</span>
                      <span className="shrink-0">
                        {formatUsdt(released)}/{formatUsdt(cap)} USDT
                      </span>
                    </div>
                    <div className="mt-[0.3125rem] flex items-center gap-[0.4375rem]">
                      <div className="h-[0.4375rem] flex-1 overflow-hidden rounded-[0.25rem] border border-[#360a94] bg-[#160657]">
                        <div
                          className="h-full rounded-[0.25rem] transition-[width] duration-500"
                          style={{
                            width: `${releasePercent}%`,
                            background: 'linear-gradient(87deg,#5854cd 0%,#bb3ef9 50.71%,#8930fd 100%)',
                          }}
                        />
                      </div>
                      <span className="w-[2.5625rem] shrink-0 text-right text-[0.625rem] leading-normal text-white">
                        {releasePercent.toFixed(1)}%
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {releaseLogs.length > 0 && (
          <section className="mt-[1.125rem]">
            <div className="flex items-center gap-[0.375rem] px-[0.125rem]">
              <ReleaseTitleIcon />
              <h2 className="text-[1rem] font-medium leading-normal text-white">{tt('釋放記錄')}</h2>
            </div>
            <div className="mt-[0.625rem] max-h-[20rem] space-y-[0.5rem] overflow-y-auto pr-[0.1875rem]">
              {releaseLogs.map((log) => {
                const releaseToken = Number(log.release_token);

                return (
                  <article key={log.id} className="px-[0.625rem] py-[0.5rem]" style={cardBg('/static/ktb/30.webp')}>
                    <div className="flex items-center justify-between gap-3 text-[0.6875rem] leading-normal text-white">
                      <span className="shrink-0 font-bold">{formatReleaseDate(log.executed_at)}</span>
                      <span className="min-w-0 text-right">
                        <span>{tt('釋放價值')}</span>
                        <span className="ml-1 font-bold text-[#5ff2c8]">
                          +{formatUsdt(Number(log.release_usdt) || 0)} USDT
                        </span>
                      </span>
                    </div>
                    <div className="mt-[0.375rem] flex flex-wrap gap-x-3 gap-y-[0.25rem] text-[0.625rem] leading-normal text-white">
                      <span>
                        {tt('幣價')} {formatUsdt(Number(log.token_price) || 0)} USDT
                      </span>
                      <span>
                        {tt('到賬數量')} {Number.isFinite(releaseToken) ? releaseToken.toFixed(2) : '--'} KTB
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <section
          data-node-reveal="benefit"
          className={`mt-[1.1875rem] px-[0.6875rem] pb-3 pt-[0.5625rem] ${revealClass('benefit', 'left')}`}
          style={cardBg('/static/ktb/41.webp')}
        >
          <div className="flex items-center">
            <CoreGemIcon />
            <div className="ml-[0.4375rem] min-w-0">
              <div className="inline-block pb-[0.1875rem] pl-[0.3125rem] pr-[0.8125rem] pt-[0.125rem]" style={cardBg('/static/ktb/43.webp')}>
                <div className="flex items-center">
                  <SmallCrestIcon />
                  <span className="ml-1 text-[0.8125rem] font-bold leading-normal text-white">{tt('節點核心權益')}</span>
                </div>
              </div>
              <div className="mt-[0.125rem] max-w-[15.625rem] leading-normal">
                <span className="text-[0.5938rem] font-normal text-white">{coreBenefitBefore}</span>
                <span className="mx-[0.125rem] text-[0.8125rem] leading-none text-[#74fcff]">3%</span>
                <span className="text-[0.5938rem] font-normal text-white">{coreBenefitAfter}</span>
              </div>
              <div className="mt-[0.0625rem] text-[0.5938rem] font-medium leading-normal text-white">
                {tt('節點綜合收益模型測算，最高可具備一年75倍增長潛力。')}
              </div>
            </div>
          </div>
        </section>

        <section
          data-node-reveal="release"
          className={`mt-[1.1875rem] px-3 pb-[0.5rem] pt-[0.375rem] ${revealClass('release', 'right')}`}
          style={cardBg('/static/ktb/45.webp')}
        >
          <div className="flex items-center">
            <ReleaseTitleIcon />
            <h2 className="ml-[0.375rem] text-[0.8125rem] font-bold leading-normal text-white">{tt('釋放規則')}</h2>
          </div>
          <div className="ml-[0.625rem] mt-2 flex items-center">
            <ReleaseClockIcon />
            <div className="ml-[0.6875rem] flex h-[2.125rem] w-[0.25rem] shrink-0 items-center justify-center">
              <div className="h-full w-[0.125rem] rounded-full bg-gradient-to-b from-[#6a48ff] via-[#b74cff] to-[#42e7ff]" />
            </div>
            <div className="ml-[0.4375rem] min-w-0 text-[0.5313rem] font-normal leading-normal text-white">
              <p>{tt('新加坡9:00，韓國10:00，美國紐約前一天20:00，按代幣池實時價格線性釋放代幣額度')}</p>
              <p>{tt('額度以 U 計價，折扣放大代幣總價值，長線逐步解鎖')}</p>
            </div>
          </div>
        </section>

        <div className="h-10" />
      </div>
    </div>
  );
}
