"use client";

import Link from "next/link";
import { useLocale } from "next-intl";
import { MegaphoneIcon } from "./icons";

const noticeBody =
  "　　各位社區夥伴：創世節點計劃正式上線，全球限量 300 個創世節點名額，名額判定規則：前 300 個累計達標 5 萬 U 的地址，達標地址即可成為創世節點，享有交易賣稅手續費 3% 分紅權益，分紅相關詳情可在節點主頁面查閱。";

export default function NoticeCard() {
  const locale = useLocale();

  return (
    <section
      className="mt-[15px] rounded-[10px] px-[15px] pb-[18.5px] pt-[23px]"
      style={{
        backgroundImage: "url('/static/ktb/50.webp')",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        backgroundSize: "98% 98%",
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-[7px] text-base font-bold leading-none text-white">
          <MegaphoneIcon className="h-[15px] w-[17px] shrink-0 text-[#8d7cff]" />
          全網公告
        </h2>
        <Link
          href={`/${locale}/notice/detail`}
          className="flex min-h-7 items-center gap-[2px] py-1 text-xs leading-none tracking-[0.04em] text-[#4ef0ff]"
        >
          查看詳情
          <span className="-mt-[1px] text-[15px] leading-none">›</span>
        </Link>
      </div>

      <div
        className="mt-[21px] px-[7.5px] py-[7.5px] text-center text-[21px] font-bold leading-[1.15] text-white"
        style={{
          background:
            "linear-gradient(90deg, rgba(190,59,231,0) 0%, rgb(190,59,231) 28.61%, rgb(125,54,255) 48.38%, rgb(48,109,245) 72.67%, rgba(48,109,245,0) 100%)",
        }}
      >
        全球創世節點 已經開放
      </div>

      <div className="mt-[16.5px] text-xs leading-[27.5px] text-white">
        <p className="line-clamp-3 break-words">{noticeBody}</p>
      </div>

      <Link
        href={`/${locale}/node`}
        className="mt-7 block rounded-[22.5px] px-[8.5px] py-[8.5px] text-center text-base font-bold leading-[1.35] text-white"
        style={{
          background:
            "linear-gradient(87deg, rgb(88,84,205) 0%, rgb(187,62,249) 50.71%, rgb(137,48,253) 100%)",
          boxShadow: "0 4.5px 11px 0.5px rgba(8,0,255,0.3)",
        }}
      >
        前往參與
      </Link>
    </section>
  );
}
