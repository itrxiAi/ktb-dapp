"use client";

import { useEffect, useState } from "react";
import { useAppKitAccount } from "@reown/appkit/react";
import { useLocale } from "next-intl";
import { useUiText } from "@/utils/use-ui-text";

const cardBackground = "bg-[length:100%_100%] bg-center bg-no-repeat";
const panelBackground = "bg-[url('/static/team/1.webp')]";
const statBackground = "bg-[url('/static/team/2.webp')]";
const inputBackground = "bg-[url('/static/team/3.webp')]";


function Avatar() {
  return (
    <div className="relative h-[3.125rem] w-[3.125rem] shrink-0 rounded-full bg-[conic-gradient(from_0deg,#7cebfb_0deg,#7cebfb_24deg,#6e2ede_88deg,#78e8fb_165deg,#78e8fb_218deg,#6928d4_285deg,#d7b5ff_330deg,#7cebfb_360deg)] p-[0.125rem] shadow-[0_0_0.875rem_rgba(61,218,238,0.35)]">
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#08052a]">
        <svg width="2rem" height="2rem" viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="11.6" r="5.2" fill="#fff" />
          <path d="M7 30c.7-6 4.1-9.4 9-9.4s8.3 3.4 9 9.4v2H7z" fill="#fff" />
        </svg>
      </div>
    </div>
  );
}

const listIconDataUri =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAYAAAByDd+UAAAEoUlEQVR4AZRWW2hcVRTd5+Qj9auUftoahhasVRlv1VbEmiatEqHfxcefliRUBdGWiA+IUVGR+pYa01gEsRJFithSpf0SUX/GQUuQYtMrYiJi0yal7WSSc1bXOfcx987cpG1g5bzW2mufs3dmooU/g4PQtWPovXgMlQvfo3b+KDBzxOLstxbT31j8f8jiv68t/v3KYnLM4p8vLP7+3OKvzyxOf2px6oDFn6MWJ0cs/hi2GN9nceJDi9/ft7Xqu7by69vodR60Eu0mA5vloBUZhpXAWmm3FsKxGEbEZkHholwr7T6mwfD26+xB56WfvVd2ArKjYVJgZjImSxs0kmzSGKgdPe2yUzPb/ihDRXJsliW7+dWYOF4WBRqzgH7N11vvDQ3NEkFM5nMwCd4uXntedh7z4cbsPudFWr7kTbwh2i3NiggtBi6QC56A6yJOy17CN7JMtxw2gpzhc1d5PsGx0ShWznCvygTdmR+Zr5+7fXJPEQ2+M2vElGJDktqU6lr1sA5ueEStZYBJBoueV6mtN/bqYF2/Dm7epYNbntBB+Ukd3PaUDjY8rYM79ui1TGYi5WfM3F7DkCYMHGVG0qULct793YgosM51R2YgsXWZkSv8GCuzjl8E1pBN4cxokiXoNrlvYhTlk59gExNZ4c8cD9Jz4j2UHSp7UfZ4HeVfYvw0hE1MbLXnu5hOQ/jG4qjdAQnRczlCDGPxsVWoisHP5CynacQx2GeA6rxBFQLWDtUF8sA9wz0j5BtZ6fk0oDbSxXG9YW7TkbKIiTlO89418CPDYsE0TarM9DTHbJbTfB7eTHyH8tzPWWe/5ms184V7UW/QJ6phc8ZuLaprXZ8O1u9Sa2gwlYhgVfeG3Tq4c48ONg7o4K7ndHD3Czq450UdbB7UQeeQWsMkoi6lAeeRmYtJRDfkJHsLcI0FmY2aUYFdN+eF3J+rX6lLPX824Wfjurl2wd0kRSOr7vEP0FHdi4DiqEtpyO+zbT++go4Uz6PjeAZHB1BmzEaXUpPG5jx60oZJWit26Wh9ASE7tcL6LE9FwIgI9w1CM49wXiNUXPOPNeSHc6gsXE1Xpnya+HnsUfiknpAQkzEW8LbikewvNVLD+uf4Sxme49OEDD7lRXFg1nOGCYVFIC80RiapyZmQm75c3jCTEYzqvH23Lm0cUNfTZCoRtUFt6XxJl7pe1qXuV3Vp22u6dP8butTzpi498JYubX9HraJh1KVxkonWjfkaZgj1TJfCyJwjO9RrtXNR9y7223/2tn6W8jJMRPI3zBgy3BbXiT8MocyvnxWO7GDUsq3Hn2FnEocTPI6OwzEO9eJWJrbacXOIYy9qCIMDrvOIKm+YdimA/aaN3anYnUBIXpis6xahUfiNRr5L2QNp7ZiEnzvD9LkYOCq2u36cUZEoETNwyvfaWJOet65rml01ngpbCT6rXACXTIKr4TtOzBfIOG+oPsoFdIRmxAKfWPPZYusmDXuCnxdqWB+5KPutVWO2WdgkaDlfiu+0mXNnBsHYo1/KCP/zVva7ujykrOrjDSpEjWh9yjhArqYuMFFUv5hXo1lFoPoeG9MPiihcBgAA//9OljmYAAAABklEQVQDAJLLRwCD6eIiAAAAAElFTkSuQmCC";

function ListIcon() {
  return <img src={listIconDataUri} alt="" aria-hidden="true" className="h-[0.875rem] w-[0.875rem] shrink-0" draggable={false} />;
}

function formatKtbFromUsdt(usdtValue: unknown, priceValue: unknown) {
  if (usdtValue == null) return "--";
  const usdt = Number(usdtValue?.toString() || 0);
  const price = Number(priceValue?.toString() || 0);
  if (!Number.isFinite(usdt)) return "--";
  if (usdt === 0) return "0";
  if (!Number.isFinite(price) || price <= 0) return "--";
  return (usdt / price).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className={`${statBackground} ${cardBackground} flex flex-col items-center justify-center gap-[0.3125rem] rounded-[0.625rem] px-2 py-[1.1563rem]`}>
      <div className="whitespace-nowrap text-[0.75rem] leading-[1.2] text-[#b8bdc5]">{label}</div>
      <div className="text-[1.1875rem] font-bold leading-[1.2] text-[#33f5ee]">{value}</div>
    </div>
  );
}

export default function TeamPage() {
  const { address } = useAppKitAccount();
  const locale = useLocale();
  const tt = useUiText();
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  const [userInfo, setUserInfo] = useState<any>(null);
  const [directCount, setDirectCount] = useState<number | null>(null);
  const [teamCount, setTeamCount] = useState<number | null>(null);
  const [directSubordinates, setDirectSubordinates] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (!address) {
      setUserInfo(null);
      setDirectCount(null);
      setTeamCount(null);
      setDirectSubordinates([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setUserInfo(null);
      setDirectCount(null);
      setTeamCount(null);
      setDirectSubordinates([]);
      try {
        const [infoResponse, directResponse, teamResponse, subordinatesResponse] = await Promise.all([
          fetch(`/api/user/info?address=${address}`),
          fetch("/api/user/subordinates-count", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ walletAddress: address, isDirect: true }),
          }),
          fetch("/api/user/subordinates-count", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ walletAddress: address, isDirect: false }),
          }),
          fetch("/api/user/subordinates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ walletAddress: address, isDirect: true }),
          }),
        ]);
        if (!infoResponse.ok || !directResponse.ok || !teamResponse.ok || !subordinatesResponse.ok) {
          throw new Error("Failed to load team data");
        }
        const [info, direct, team, subordinates] = await Promise.all([infoResponse.json(), directResponse.json(), teamResponse.json(), subordinatesResponse.json()]);
        if (cancelled) return;
        setUserInfo(info?.address ? info : null);
        setDirectCount(Number(direct?.total || direct?.count || 0));
        setTeamCount(Number(team?.total || team?.count || 0));
        setDirectSubordinates(Array.isArray(subordinates?.data) ? subordinates.data : []);
      } catch {
        if (!cancelled) {
          setUserInfo(null);
          setDirectCount(null);
          setTeamCount(null);
          setDirectSubordinates([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [address]);

  const walletAddress = address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "--";
  const referrerAddress = userInfo?.superior || "--";
  const inviteUrl = address && origin ? `${origin}/${locale}?ref=${address.toLowerCase()}` : "--";
  const canCopy = Boolean(address && origin);
  const snapshot = userInfo?.snapshot;
  const directHoldingKtb = formatKtbFromUsdt(snapshot?.direct_holding_usdt, snapshot?.token_price);
  const teamHoldingKtb = formatKtbFromUsdt(snapshot?.team_holding_usdt, snapshot?.token_price);
  const teamLevel = userInfo?.team_level || 0;
  const levelText = !address || loading || !userInfo
    ? "--"
    : userInfo?.is_valid
      ? tt("等級: T{level} · 有效賬號", { level: teamLevel })
      : tt("等級: T{level}", { level: teamLevel });

  async function copyInvite() {
    if (!canCopy) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 bg-[url('/static/team/0.webp')] bg-cover bg-top" />
      <div
        className="relative z-10 mx-auto w-full max-w-[26.875rem] px-[0.9375rem] pb-[5.375rem] pt-[0.9375rem] text-[#b8bdc5]"
        style={{ fontFamily: 'PingFang SC, "Microsoft YaHei", system-ui, -apple-system, BlinkMacSystemFont, sans-serif' }}
      >
      <section className={`${panelBackground} ${cardBackground} flex items-center gap-[0.5313rem] rounded-[0.625rem] px-[0.9375rem] py-[0.625rem]`}>
        <Avatar />
        <div className="min-w-0">
          <div className="text-[1rem] font-bold leading-[1.25] text-white">{walletAddress}</div>
          <div className="mt-[0.2813rem] text-[0.625rem] font-medium leading-[1.3] text-[#c8d0df]">{levelText}</div>
        </div>
      </section>

      <section className="mt-[0.9375rem] grid grid-cols-2 gap-x-[0.6563rem] gap-y-[0.9375rem]">
        <StatCard label={tt("直推地址數")} value={directCount == null ? "--" : String(directCount)} />
        <StatCard label={tt("團隊地址數")} value={teamCount == null ? "--" : String(teamCount)} />
        <StatCard label={tt("直推持倉幣量(KTB)")} value={directHoldingKtb} />
        <StatCard label={tt("團隊持倉幣量(KTB)")} value={teamHoldingKtb} />
      </section>

      <section className={`${panelBackground} ${cardBackground} mt-[0.9375rem] rounded-[0.625rem] px-[0.875rem] pb-[1.125rem] pt-[0.9375rem]`}>
        <h2 className="text-[1rem] leading-[1.25] text-white">{tt("推薦人")}</h2>
        <div className={`${inputBackground} ${cardBackground} mt-[0.75rem] flex w-full items-center rounded-[0.625rem] py-[0.1875rem] pl-[0.6875rem] pr-[0.1875rem]`}>
          <div className="no-scrollbar min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[0.75rem] leading-[1.4] text-[#b8bdc5]">
            {referrerAddress}
          </div>
        </div>
      </section>

      <section className={`${panelBackground} ${cardBackground} mt-[0.9375rem] rounded-[0.625rem] px-[0.875rem] pb-[1.125rem] pt-[0.9375rem]`}>
        <h2 className="text-[1rem] leading-[1.25] text-white">{tt("我的邀請鏈接")}</h2>
        <div className={`${inputBackground} ${cardBackground} mt-[0.75rem] flex w-full items-center gap-[0.625rem] rounded-[0.625rem] py-[0.1875rem] pl-[0.6875rem] pr-[0.1875rem]`}>
          <div className="no-scrollbar min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[0.75rem] leading-[1.4] text-[#b8bdc5]">
            {inviteUrl}
          </div>
          <button
            type="button"
            onClick={copyInvite}
            disabled={!canCopy}
            className="flex h-[1.9063rem] shrink-0 items-center justify-center whitespace-nowrap rounded-[0.4688rem] bg-[#b464fe] px-[0.625rem] text-[0.6875rem] leading-none text-white active:opacity-75 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {tt("複製鏈接")}
          </button>
        </div>
      </section>

      <section className="mt-[0.9375rem] flex flex-col gap-[0.75rem] rounded-[0.625rem] bg-[url('/static/team/4.webp')] bg-[length:100%_100%] bg-center bg-no-repeat px-[0.9375rem] pb-[1.3125rem] pt-[0.9375rem]">
        <div className="flex items-center gap-[0.375rem]">
          <ListIcon />
          <h2 className="text-[1rem] leading-[1.25] text-white">{tt("直推清單")}</h2>
        </div>

        <div className="grid grid-cols-[3fr_2fr_4fr_4fr] rounded-[0.625rem] bg-[url('/static/team/7.webp')] bg-[length:100%_100%] bg-center bg-no-repeat px-[0.625rem] py-[0.5938rem] text-center">
          <div className="text-[0.6875rem] leading-[1.25] text-[#929caa]">{tt("地址")}</div>
          <div className="text-[0.6875rem] leading-[1.25] text-[#929caa]">{tt("等級")}</div>
          <div className="text-[0.6875rem] leading-[1.25] text-[#929caa]">{tt("個人持倉(KTB)")}</div>
          <div className="text-[0.6875rem] leading-[1.25] text-[#929caa]">{tt("團隊質押(KTB)")}</div>
        </div>

        {directSubordinates.length ? (
          <div className="flex flex-col gap-[0.5rem]">
            {directSubordinates.map((row) => (
              <div key={row.address} className="grid grid-cols-[3fr_2fr_4fr_4fr] items-center rounded-[0.5rem] bg-black/20 px-[0.625rem] py-[0.5625rem] text-center">
                <div className="truncate text-[0.6875rem] leading-[1.25] text-white">{row.address}</div>
                <div className="text-[0.6875rem] leading-[1.25] text-white">T{row.team_level || 0}</div>
                <div className="text-[0.6875rem] leading-[1.25] text-[#33f5ee]">{formatKtbFromUsdt(row.snapshot?.self_holding_usdt, row.snapshot?.token_price)}</div>
                <div className="text-[0.6875rem] leading-[1.25] text-[#33f5ee]">{formatKtbFromUsdt(row.snapshot?.team_holding_usdt, row.snapshot?.token_price)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-center py-[1.25rem] text-[0.75rem] leading-[1.3] text-[#929caa]">
            {loading ? tt("載入中...") : !address ? tt("請先連接錢包") : tt("暫無數據")}
          </div>
        )}
      </section>

        {copied && (
          <div className="pointer-events-none fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 rounded-[0.3125rem] bg-black/70 px-[1.25rem] py-[0.625rem] text-[0.8125rem] text-white">
            {tt("邀請鏈接已複製")}
          </div>
        )}
      </div>
    </>
  );
}
