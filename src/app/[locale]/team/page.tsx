"use client";

import { useState } from "react";

const cardBackground = "bg-[length:100%_100%] bg-center bg-no-repeat";
const panelBackground = "bg-[url('/static/team/1.webp')]";
const statBackground = "bg-[url('/static/team/2.webp')]";
const inputBackground = "bg-[url('/static/team/3.webp')]";

const walletAddress = "0x05Fb...5B5c";
const referrerAddress = "0xb86F53C28F02a6d9eBab4a25bd053edF84A05D3B";
const inviteUrl = "https://ktb.91kuaifa.com/#/?ref=0x05Fb53C28F02a6d9eBab4a25bd053edF84A05B5c";

function Avatar() {
  return (
    <div className="relative h-[50px] w-[50px] shrink-0 rounded-full bg-[conic-gradient(from_0deg,#7cebfb_0deg,#7cebfb_24deg,#6e2ede_88deg,#78e8fb_165deg,#78e8fb_218deg,#6928d4_285deg,#d7b5ff_330deg,#7cebfb_360deg)] p-[2px] shadow-[0_0_14px_rgba(61,218,238,0.35)]">
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#08052a]">
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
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
  return <img src={listIconDataUri} alt="" aria-hidden="true" className="h-[14px] w-[14px] shrink-0" draggable={false} />;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className={`${statBackground} ${cardBackground} flex flex-col items-center justify-center gap-[5px] rounded-[10px] px-2 py-[18.5px]`}>
      <div className="whitespace-nowrap text-[12px] leading-[1.2] text-[#b8bdc5]">{label}</div>
      <div className="text-[19px] font-bold leading-[1.2] text-[#33f5ee]">{value}</div>
    </div>
  );
}

export default function TeamPage() {
  const [copied, setCopied] = useState(false);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  }

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 bg-[url('/static/team/0.webp')] bg-cover bg-top" />
      <div
        className="relative z-10 mx-auto w-full max-w-[430px] px-[15px] pb-[86px] pt-[15px] text-[#b8bdc5]"
        style={{ fontFamily: 'PingFang SC, "Microsoft YaHei", system-ui, -apple-system, BlinkMacSystemFont, sans-serif' }}
      >
      <section className={`${panelBackground} ${cardBackground} flex items-center gap-[8.5px] rounded-[10px] px-[15px] py-[10px]`}>
        <Avatar />
        <div className="min-w-0">
          <div className="text-[16px] font-bold leading-[1.25] text-white">{walletAddress}</div>
          <div className="mt-[4.5px] text-[10px] font-medium leading-[1.3] text-[#c8d0df]">等級: T0 · 有效賬號</div>
        </div>
      </section>

      <section className="mt-[15px] grid grid-cols-2 gap-x-[10.5px] gap-y-[15px]">
        <StatCard label="直推地址數" value="0" />
        <StatCard label="團隊地址數" value="0" />
        <StatCard label="直推質押幣量(KTB)" value="0" />
        <StatCard label="團隊質押幣量(KTB)" value="0" />
      </section>

      <section className={`${panelBackground} ${cardBackground} mt-[15px] rounded-[10px] px-[14px] pb-[18px] pt-[15px]`}>
        <h2 className="text-[16px] leading-[1.25] text-white">推薦人</h2>
        <div className={`${inputBackground} ${cardBackground} mt-[12px] flex w-full items-center rounded-[10px] py-[3px] pl-[11px] pr-[3px]`}>
          <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-[12px] leading-[1.4] text-[#b8bdc5]">
            {referrerAddress}
          </div>
        </div>
      </section>

      <section className={`${panelBackground} ${cardBackground} mt-[15px] rounded-[10px] px-[14px] pb-[18px] pt-[15px]`}>
        <h2 className="text-[16px] leading-[1.25] text-white">我的邀請碼</h2>
        <div className={`${inputBackground} ${cardBackground} mt-[12px] flex w-full items-center gap-[10px] rounded-[10px] py-[3px] pl-[11px] pr-[3px]`}>
          <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-[12px] leading-[1.4] text-[#b8bdc5]">
            {inviteUrl}
          </div>
          <button
            type="button"
            onClick={copyInvite}
            className="flex h-[30.5px] shrink-0 items-center justify-center whitespace-nowrap rounded-[7.5px] bg-[#b464fe] px-[10px] text-[11px] leading-none text-white active:opacity-75"
          >
            複製邀請碼
          </button>
        </div>
      </section>

      <section className="mt-[15px] flex flex-col gap-[12px] rounded-[10px] bg-[url('/static/team/4.webp')] bg-[length:100%_100%] bg-center bg-no-repeat px-[15px] pb-[21px] pt-[15px]">
        <div className="flex items-center gap-[6px]">
          <ListIcon />
          <h2 className="text-[16px] leading-[1.25] text-white">直推清單</h2>
        </div>

        <div className="grid grid-cols-[3fr_2fr_4fr_4fr] rounded-[10px] bg-[url('/static/team/7.webp')] bg-[length:100%_100%] bg-center bg-no-repeat px-[10px] py-[9.5px] text-center">
          <div className="text-[11px] leading-[1.25] text-[#929caa]">地址</div>
          <div className="text-[11px] leading-[1.25] text-[#929caa]">等級</div>
          <div className="text-[11px] leading-[1.25] text-[#929caa]">個人持倉(KTB)</div>
          <div className="text-[11px] leading-[1.25] text-[#929caa]">團隊質押(KTB)</div>
        </div>

        <div className="flex items-center justify-center py-[20px] text-[12px] leading-[1.3] text-[#929caa]">暫無數據</div>
      </section>

        {copied && (
          <div className="pointer-events-none fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 rounded-[5px] bg-black/70 px-[20px] py-[10px] text-[13px] text-white">
            邀請鏈接已複製
          </div>
        )}
      </div>
    </>
  );
}
