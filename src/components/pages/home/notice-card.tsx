"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useUiText } from "@/utils/use-ui-text";
import { MegaphoneIcon } from "./icons";

const noticeBody =
  "各位社區夥伴：創世節點計劃正式上線，全球限量 300 個創世節點名額，名額判定規則：前 300 個累計達標 5 萬 U 的地址，達標地址即可成為創世節點，享有交易賣稅手續費 3% 分紅權益，分紅相關詳情可在節點主頁面查閱。";

export default function NoticeCard() {
  const locale = useLocale();
  const tt = useUiText();
  const [dbNotice, setDbNotice] = useState<{ id: number; title: string; content: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/notice/latest?locale=${encodeURIComponent(locale)}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled && json?.data) setDbNotice(json.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const title = dbNotice ? dbNotice.title : tt("全球創世節點 已經開放");
  const body = dbNotice ? dbNotice.content : tt(noticeBody);
  const detailHref = dbNotice ? `/${locale}/notice/detail?id=${dbNotice.id}` : `/${locale}/notice/detail`;

  return (
    <section
      className="mt-[0.9375rem] rounded-[0.625rem] px-[0.9375rem] pb-[1.1563rem] pt-[1.4375rem]"
      style={{
        backgroundImage: "url('/static/ktb/50.webp')",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        backgroundSize: "98% 98%",
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-[0.4375rem] text-base font-bold leading-none text-white">
          <MegaphoneIcon className="h-[0.9375rem] w-[1.0625rem] shrink-0 text-[#8d7cff]" />
          {tt("全網公告")}
        </h2>
        <Link
          href={detailHref}
          className="flex min-h-7 items-center gap-[0.125rem] py-1 text-xs leading-none tracking-[0.04em] text-[#4ef0ff]"
        >
          {tt("查看詳情")}
          <span className="-mt-[0.0625rem] text-[0.9375rem] leading-none">›</span>
        </Link>
      </div>

      <div
        className="mt-[1.3125rem] px-[0.4688rem] py-[0.4688rem] text-center text-[1.3125rem] font-bold leading-[1.15] text-white"
        style={{
          background:
            "linear-gradient(90deg, rgba(190,59,231,0) 0%, rgb(190,59,231) 28.61%, rgb(125,54,255) 48.38%, rgb(48,109,245) 72.67%, rgba(48,109,245,0) 100%)",
        }}
      >
        {title}
      </div>

      <div className="mt-[1.0313rem] text-xs leading-[1.7188rem] text-white">
        <p className="line-clamp-3 break-words">{body}</p>
      </div>

      <Link
        href={`/${locale}/node`}
        className="mt-7 block rounded-[1.4063rem] px-[0.5313rem] py-[0.5313rem] text-center text-base font-bold leading-[1.35] text-white"
        style={{
          background:
            "linear-gradient(87deg, rgb(88,84,205) 0%, rgb(187,62,249) 50.71%, rgb(137,48,253) 100%)",
          boxShadow: "0 0.2813rem 0.6875rem 0.0313rem rgba(8,0,255,0.3)",
        }}
      >
        {tt("前往參與")}
      </Link>
    </section>
  );
}
