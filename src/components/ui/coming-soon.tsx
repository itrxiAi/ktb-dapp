"use client";

import { useEffect, useState } from "react";
import { useUiText } from "@/utils/use-ui-text";

/**
 * 原版 uni-simple-toast 风格的全局「敬请期待」toast：
 * 小号深色胶囊居中、无全屏背景、1.5 秒自动消失。
 * 任何组件调用 toastComingSoon() 即可触发，宿主挂在 client-layout。
 */

const EVENT_NAME = "ktb-coming-soon-toast";

export function toastComingSoon() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT_NAME));
}

export default function ComingSoonToastHost() {
  const tt = useUiText();
  const [visibleKey, setVisibleKey] = useState<number | null>(null);

  useEffect(() => {
    const show = () => setVisibleKey(Date.now());
    window.addEventListener(EVENT_NAME, show);
    return () => window.removeEventListener(EVENT_NAME, show);
  }, []);

  useEffect(() => {
    if (visibleKey === null) return;
    const timer = setTimeout(() => setVisibleKey(null), 1500);
    return () => clearTimeout(timer);
  }, [visibleKey]);

  if (visibleKey === null) return null;

  return (
    <div
      role="status"
      className="pointer-events-none fixed left-1/2 top-1/2 z-[70] -translate-x-1/2 -translate-y-1/2 leading-none text-white"
      style={{
        // 原版 uni-simple-toast 不参与 rpx 缩放，固定 px 对齐
        background: 'rgba(17, 17, 17, 0.7)',
        borderRadius: 5,
        padding: '10px 20px',
        fontSize: 13,
      }}
    >
      {tt("敬請期待")}
    </div>
  );
}
