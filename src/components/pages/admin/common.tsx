"use client";

import React from "react";

/* ─── 共用请求 ─────────────────────────────────────────────── */

export async function apiFetch(token: string, path: string, options: RequestInit = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || `请求失败: ${res.status}`);
  return json;
}

/* ─── 格式化 ──────────────────────────────────────────────── */

export function fmt(value: unknown, digits = 4) {
  const n = Number(value?.toString() || 0);
  return Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: digits }) : "0";
}

export function CopyableShort({ text, className }: { text?: string | null; className?: string }) {
  const [copied, setCopied] = React.useState(false);
  if (!text) return <>--</>;
  return (
    <span
      title={text}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
      className={`cursor-copy transition-colors hover:text-white ${copied ? "text-green-400" : ""} ${className || ""}`}
    >
      {copied ? "已复制" : shortAddress(text)}
    </span>
  );
}

export function shortAddress(address?: string | null) {
  if (!address) return "--";
  return `${address.slice(0, 8)}...${address.slice(-6)}`;
}

export function dateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString() : "--";
}

export function yesterdayUtc() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().split("T")[0];
}

/* ─── UI 元件（hak 风格） ──────────────────────────────────── */

export function Panel({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-white/20 bg-white/5 p-4">
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl border border-white/20 bg-white/5 p-4">
      <div className="text-xs uppercase tracking-wide text-white/40">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tone || "text-white"}`}>{value}</div>
    </div>
  );
}

export function CopyableAddress({ address, className }: { address: string; className?: string }) {
  return (
    <span className={`flex min-w-0 flex-1 items-center gap-1 ${className || ""}`}>
      <span className="truncate font-mono text-xs text-white/45" title={address}>{address}</span>
      <button
        type="button"
        title="复制地址"
        onClick={(e) => {
          e.stopPropagation();
          navigator.clipboard.writeText(address);
        }}
        className="flex-shrink-0 rounded p-0.5 text-white/35 transition-colors hover:bg-white/10"
      >
        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      </button>
    </span>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-white/40">{label}</span>
      <span className="text-white/85">{children}</span>
    </div>
  );
}

export const inputCls = "rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-blue-400";
export const btnCls = "rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40";
export const btnGhostCls = "rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white/70 hover:bg-white/20";
export const thCls = "p-2 text-left font-normal text-white/40";
export const thRightCls = "p-2 text-right font-normal text-white/40";
export const tdCls = "p-2";
