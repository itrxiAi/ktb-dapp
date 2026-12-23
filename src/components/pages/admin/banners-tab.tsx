"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Panel, apiFetch, btnCls, inputCls } from "./common";

const SLOTS = [
  { key: "genesis", label: "第 1 张（创世节点）" },
  { key: "yield", label: "第 2 张（质押收益）" },
  { key: "team", label: "第 3 张（团队激励）" },
] as const;

type Override = { image?: string; tag?: string; title?: string; subtitle?: string; link?: string };

export default function BannersTab({ token }: { token: string }) {
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const json = await apiFetch(token, "/api/admin/config");
      const row = (json.data || []).find((r: any) => r.key === "home.slideOverrides");
      if (row?.value) {
        try { setOverrides(JSON.parse(row.value)); } catch { setOverrides({}); }
      } else {
        setOverrides({});
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const setField = (slot: string, field: keyof Override, value: string) => {
    setOverrides((prev) => ({
      ...prev,
      [slot]: { ...(prev[slot] || {}), [field]: value },
    }));
  };

  const save = async () => {
    setMsg("");
    try {
      // 清理空字段和空 slot
      const cleaned: Record<string, Override> = {};
      for (const [slot, override] of Object.entries(overrides)) {
        const entries = Object.entries(override).filter(([, v]) => v && String(v).trim() !== "");
        if (entries.length) cleaned[slot] = Object.fromEntries(entries);
      }
      await apiFetch(token, "/api/admin/config", {
        method: "POST",
        body: JSON.stringify({ key: "home.slideOverrides", value: JSON.stringify(cleaned) }),
      });
      setMsg("已保存，首页轮播约 1 分钟内生效（配置缓存）");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Panel title="首页轮播管理">
      <div className="text-xs text-white/40">
        覆盖内置轮播的文案/背景图/跳转链接；留空的字段保持内置默认。覆盖后文案为原文直出（不再做多语言翻译）。
      </div>
      {loading && <div className="text-sm text-white/40">加载中…</div>}
      <div className="grid gap-4 lg:grid-cols-3">
        {SLOTS.map((slot) => {
          const value = overrides[slot.key] || {};
          return (
            <div key={slot.key} className="space-y-2 rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="text-sm font-semibold text-white/70">{slot.label}</div>
              {(["image", "tag", "title", "subtitle", "link"] as const).map((field) => (
                <div key={field}>
                  <div className="mb-1 text-xs text-white/40">{{ image: "背景图路径", tag: "标签", title: "主标题", subtitle: "副标题", link: "跳转链接（可空）" }[field]}</div>
                  <input
                    value={value[field] || ""}
                    onChange={(e) => setField(slot.key, field, e.target.value)}
                    placeholder={field === "image" ? "/assets/2-C_XnqLN5.png" : "留空=默认"}
                    className={`${inputCls} w-full ${field === "image" || field === "link" ? "font-mono text-xs" : ""}`}
                  />
                </div>
              ))}
              {value.image && (
                <img src={value.image} alt="" className="h-20 w-full rounded-lg object-cover" />
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <button onClick={() => void save()} className={btnCls}>保存</button>
        {msg && <span className="text-sm text-yellow-300">{msg}</span>}
      </div>
    </Panel>
  );
}
