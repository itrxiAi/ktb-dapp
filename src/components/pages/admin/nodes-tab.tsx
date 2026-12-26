"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Panel, StatCard, apiFetch, btnCls, dateTime, fmt, inputCls, shortAddress } from "./common";

export default function NodesTab({ token, initialSearch, onSummary }: { token: string; initialSearch?: string; onSummary?: (summary: any) => void }) {
  const [nodeSearch, setNodeSearch] = useState(initialSearch || "");
  const [nodes, setNodes] = useState<any[]>([]);
  const [genesisNodes, setGenesisNodes] = useState<any[]>([]);
  const [nodeSummary, setNodeSummary] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (searchValue = nodeSearch) => {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch(token, `/api/admin/nodes?search=${encodeURIComponent(searchValue.trim().toLowerCase())}`);
      setNodes(json.data || []);
      setGenesisNodes(json.genesisNodes || []);
      setNodeSummary(json.summary || null);
      onSummary?.(json.summary || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [token, nodeSearch, onSummary]);

  useEffect(() => { void load(initialSearch || ""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [initialSearch]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="认购笔数" value={nodeSummary?.subscriptions || 0} />
        <StatCard label="投入" value={`${fmt(nodeSummary?.investUsdt)} USDT`} />
        <StatCard label="已释放" value={`${fmt(nodeSummary?.releasedUsdt)} USDT`} />
        <StatCard label="达标创世节点" value={`${nodeSummary?.qualifiedCount || 0}/300`} />
      </div>

      <Panel title="节点认购记录">
        <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="flex flex-wrap gap-2">
          <input value={nodeSearch} onChange={(e) => setNodeSearch(e.target.value)} placeholder="按用户地址搜索" className={`${inputCls} w-72 font-mono`} />
          <button className={btnCls} disabled={loading}>{loading ? "查询中…" : "查询"}</button>
        </form>
        {error && <div className="text-sm text-red-400">{error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[71.875rem] text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-white/40">
                <th className="p-2 font-normal">时间</th><th className="p-2 font-normal">用户</th><th className="p-2 font-normal">阶段</th><th className="p-2 text-right font-normal">周期</th><th className="p-2 text-right font-normal">折扣</th><th className="p-2 text-right font-normal">投入U</th><th className="p-2 text-right font-normal">总价值</th><th className="p-2 text-right font-normal">日释放</th><th className="p-2 text-right font-normal">已释放</th><th className="p-2 font-normal">状态</th><th className="p-2 font-normal">链上单号</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map((row) => (
                <tr key={row.id} className="border-t border-white/10">
                  <td className="p-2 text-xs text-white/60">{dateTime(row.created_at)}</td>
                  <td className="p-2 font-mono text-xs">{<span title={row.user_address}>{shortAddress(row.user_address)}</span>}</td>
                  <td className="p-2">{row.phase}</td>
                  <td className="p-2 text-right">{row.period_days}d</td>
                  <td className="p-2 text-right">{fmt(row.discount)}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.invest_usdt)}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.total_value_usdt)}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.daily_release)}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.released_usdt)}</td>
                  <td className="p-2">{row.status}</td>
                  <td className="p-2 font-mono text-xs text-white/50">{row.chain_order_id ? <span title={row.chain_order_id}>{<span title={row.chain_order_id}>{shortAddress(row.chain_order_id)}</span>}</span> : "--"}</td>
                </tr>
              ))}
              {!nodes.length && <tr><td colSpan={11} className="p-6 text-center text-white/30">暂无认购记录</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="创世节点进度">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[47.5rem] text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-white/40">
                <th className="p-2 font-normal">用户</th><th className="p-2 text-right font-normal">累计投入U</th><th className="p-2 font-normal">达标</th><th className="p-2 text-right font-normal">份数</th><th className="p-2 text-right font-normal">排名</th><th className="p-2 text-right font-normal">累计分红</th>
              </tr>
            </thead>
            <tbody>
              {genesisNodes.map((row) => (
                <tr key={row.user_address} className="border-t border-white/10">
                  <td className="p-2 font-mono text-xs">{row.user_address}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.accumulated)}</td>
                  <td className="p-2">{row.qualified ? <span className="text-green-400">是</span> : <span className="text-white/40">否</span>}</td>
                  <td className="p-2 text-right tabular-nums">{row.shares ?? 0}</td><td className="p-2 text-right">{row.rank || "--"}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.dividend_total)}</td>
                </tr>
              ))}
              {!genesisNodes.length && <tr><td colSpan={6} className="p-6 text-center text-white/30">暂无创世节点记录</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
