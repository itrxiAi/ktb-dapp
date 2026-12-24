"use client";

import HomeCarousel from "@/components/pages/home/home-carousel";
import NoticeCard from "@/components/pages/home/notice-card";
import HomeLowerSections from "@/components/pages/home/home-sections";

/**
 * 首頁静态复刻（参考站 #/）。
 * 数据全部来自 doc/ref-site/menu-首頁/dom.html，均为 mock；
 * 轮播只保留点击切换的纯 UI 交互，不包含任何业务请求。
 */
export default function HomePage() {
  return (
    <div
      className="min-h-screen overflow-hidden text-white"
      style={{
        backgroundImage: "url('/static/ktb/1.webp')",
        backgroundPosition: "center top",
        backgroundRepeat: "no-repeat",
        backgroundSize: "cover",
        fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      }}
    >
      <div className="mx-auto w-full max-w-[26.875rem] px-[0.9375rem] pb-[0.9375rem] pt-[0.9375rem]">
        <HomeCarousel />
        <NoticeCard />
        <HomeLowerSections />
      </div>
    </div>
  );
}
