"use client";

import React, { useCallback, useEffect, useState } from "react";
import OverviewTab from "@/components/pages/admin/overview-tab";
import QueryTab from "@/components/pages/admin/query-tab";
import UsersTab from "@/components/pages/admin/users-tab";
import NodesTab from "@/components/pages/admin/nodes-tab";
import WithdrawalsTab from "@/components/pages/admin/withdrawals-tab";
import WalletsTab from "@/components/pages/admin/wallets-tab";
import HoldersTab from "@/components/pages/admin/holders-tab";
import RewardsTab from "@/components/pages/admin/rewards-tab";
import NoticesTab from "@/components/pages/admin/notices-tab";
import BannersTab from "@/components/pages/admin/banners-tab";
import ConfigTab from "@/components/pages/admin/config-tab";
import TasksTab from "@/components/pages/admin/tasks-tab";
import { apiFetch, btnCls, inputCls } from "@/components/pages/admin/common";

const TABS = [
  { key: "overview", label: "总览" },
  { key: "query", label: "数据查询" },
  { key: "users", label: "用户" },
  { key: "nodes", label: "节点" },
  { key: "withdrawals", label: "提现" },
  { key: "wallets", label: "钱包监控" },
  { key: "holders", label: "持币监控" },
  { key: "rewards", label: "奖励管理" },
  { key: "notices", label: "公告管理" },
  { key: "banners", label: "轮播管理" },
  { key: "config", label: "配置" },
  { key: "tasks", label: "任务" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function AdminPage() {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [tab, setTab] = useState<TabKey>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [configs, setConfigs] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [nodeSummary, setNodeSummary] = useState<any>(null);
  const [keeper, setKeeper] = useState<any>(null);
  const [userNodesSearch, setUserNodesSearch] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setToken(localStorage.getItem("ktb_admin_token") || "");
  }, []);

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, type: "account" }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message || "登录失败");
      localStorage.setItem("ktb_admin_token", json.token);
      setToken(json.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const load = useCallback(async () => {
    if (!token) return;
    // keeper 需要多次链上调用可能很慢，用 allSettled 避免拖垮其他数据
    const [stat, cfg, wd, nd, kp] = await Promise.allSettled([
      apiFetch(token, "/api/admin/statistic"),
      apiFetch(token, "/api/admin/config"),
      apiFetch(token, "/api/admin/withdrawals"),
      apiFetch(token, "/api/admin/nodes"),
      apiFetch(token, "/api/admin/keeper"),
    ]);
    if (stat.status === "fulfilled") setOverview(stat.value);
    if (cfg.status === "fulfilled") setConfigs(cfg.value.data || []);
    if (wd.status === "fulfilled") setWithdrawals(wd.value.data || []);
    if (nd.status === "fulfilled") setNodeSummary(nd.value.summary || null);
    if (kp.status === "fulfilled") setKeeper(kp.value.data || null);
    if (stat.status === "rejected") setError(stat.reason instanceof Error ? stat.reason.message : String(stat.reason));
  }, [token]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  const openUserNodes = useCallback((address: string) => {
    setUserNodesSearch(address);
    setTab("nodes");
  }, []);

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4 text-white">
        <form onSubmit={login} className="w-full max-w-sm space-y-3 rounded-xl border border-white/20 bg-white/5 p-6">
          <h1 className="text-2xl font-bold">KTB Admin</h1>
          <input value={username} onChange={(event) => setUsername(event.target.value)} className={`${inputCls} w-full`} placeholder="用户名" />
          <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" className={`${inputCls} w-full`} placeholder="密码" />
          <button className={`${btnCls} w-full`}>登录</button>
          {error && <div className="text-sm text-red-400">{error}</div>}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black p-6 text-white">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">KTB Admin Dashboard</h1>
          <div className="flex gap-2">
            <button onClick={() => void load()} className="rounded-lg bg-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/20">刷新</button>
            <button onClick={() => { localStorage.removeItem("ktb_admin_token"); setToken(""); }} className="rounded-lg bg-red-700/80 px-4 py-2 text-sm hover:bg-red-600">退出</button>
          </div>
        </div>

        {error && <div className="rounded-xl border border-red-800 bg-red-950/40 p-3 text-red-300">{error}</div>}

        <div className="border-b border-white/20">
          <nav className="flex flex-wrap gap-1">
            {TABS.map((item) => (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={`px-4 py-2 text-sm ${
                  tab === item.key
                    ? "border-b-2 border-blue-400 text-blue-400"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        {tab === "overview" && <OverviewTab overview={overview} nodeSummary={nodeSummary} keeper={keeper} />}
        {tab === "query" && <QueryTab token={token} />}
        {tab === "users" && <UsersTab token={token} onOpenUserNodes={openUserNodes} />}
        {tab === "nodes" && <NodesTab token={token} initialSearch={userNodesSearch} onSummary={setNodeSummary} />}
        {tab === "withdrawals" && <WithdrawalsTab withdrawals={withdrawals} />}
        {tab === "wallets" && <WalletsTab token={token} />}
        {tab === "holders" && <HoldersTab token={token} />}
        {tab === "rewards" && <RewardsTab token={token} />}
        {tab === "notices" && <NoticesTab token={token} />}
        {tab === "banners" && <BannersTab token={token} />}
        {tab === "config" && <ConfigTab token={token} configs={configs} onSaved={load} />}
        {tab === "tasks" && <TasksTab token={token} onDone={load} />}
      </div>
    </div>
  );
}
