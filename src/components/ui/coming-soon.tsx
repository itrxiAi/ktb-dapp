"use client";

import { useEffect, useState } from "react";
import { useUiText } from "@/utils/use-ui-text";

/**
 * 「敬请期待」遮盖层。两种用法：
 * - 页面遮罩（默认）：常驻覆盖，功能未开放期间挡住页面内容
 * - 点击反馈（transient）：短暂显示后自动消失，用于未开放的入口按钮
 */
export default function ComingSoonOverlay({
  transient = false,
  onDone,
}: {
  transient?: boolean;
  onDone?: () => void;
}) {
  const tt = useUiText();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!transient) return;
    const timer = setTimeout(() => {
      setVisible(false);
      onDone?.();
    }, 1500);
    return () => clearTimeout(timer);
  }, [transient, onDone]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(10,6,32,0.72)] backdrop-blur-[0.1875rem]"
      onClick={transient ? () => { setVisible(false); onDone?.(); } : undefined}
    >
      <div className="rounded-[0.875rem] border border-[rgba(141,124,255,0.35)] bg-[#1a1440] px-[2.5rem] py-[1.5rem] text-center shadow-[0_0_2rem_rgba(125,54,255,0.35)]">
        <div className="text-[1.125rem] font-bold tracking-[0.2em] text-white">{tt("敬請期待")}</div>
      </div>
    </div>
  );
}
