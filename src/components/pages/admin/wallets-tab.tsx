"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Panel, CopyableAddress, apiFetch, btnCls, btnGhostCls, fmt, inputCls } from "./common";

function BalanceCell({ balances }: { balances: Record<string, string> }) {
  return (
    <div className="flex flex-wrap gap-3 text-sm tabular-nums">
      <span className="text-yellow-300">KTB {fmt(balances.KTB)}</span>
      <span className="text-green-300">USDT {fmt(balances.USDT)}</span>
      <span className="text-orange-300">MATIC {fmt(balances.MATIC, 4)}</span>
    </div>
  );
}

export default function WalletsTab({ token }: { token: string }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [newAddress, setNewAddress] = useState("");
  const [newRemark, setNewRemark] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch(token, "/api/admin/wallets");
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const addWatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(token, "/api/admin/wallets", { method: "POST", body: JSON.stringify({ address: newAddress.trim(), remark: newRemark.trim() }) });
      setNewAddress("");
      setNewRemark("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const removeWatch = async (address: string) => {
    try {
      await apiFetch(token, `/api/admin/wallets?address=${encodeURIComponent(address)}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="地址监控"
        action={<button onClick={() => void load()} className={btnGhostCls}>{loading ? "刷新中…" : "刷新"}</button>}
      >
        {error && <div className="text-sm text-red-400">{error}</div>}

        <div className="space-y-2">
          <h3 className="text-sm font-medium uppercase tracking-wide text-white/50">系统钱包</h3>
          <div className="grid gap-2">
            {(data?.systemWallets || []).map((row: any) => (
              <div key={row.key} className="rounded-lg border border-white/10 bg-black/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white/80">{row.label}</span>
                  <CopyableAddress address={row.address} className="max-w-[21.25rem]" />
                </div>
                <div className="mt-2"><BalanceCell balances={row.balances} /></div>
              </div>
            ))}
            {data && !data.systemWallets.length && <div className="text-sm text-white/30">未配置系统钱包</div>}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium uppercase tracking-wide text-white/50">自定义监控</h3>
          <div className="grid gap-2">
            {(data?.customWallets || []).map((row: any) => (
              <div key={row.address} className="rounded-lg border border-white/10 bg-black/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-white/80">{row.remark || "未备注"}</span>
                  <div className="flex items-center gap-2">
                    <CopyableAddress address={row.address} className="max-w-[18.75rem]" />
                    <button onClick={() => void removeWatch(row.address)} className="rounded bg-red-700/70 px-2 py-1 text-xs hover:bg-red-600">删除</button>
                  </div>
                </div>
                <div className="mt-2"><BalanceCell balances={row.balances} /></div>
              </div>
            ))}
            {data && !data.customWallets.length && <div className="text-sm text-white/30">暂无自定义监控地址</div>}
          </div>
          <form onSubmit={addWatch} className="flex flex-wrap gap-2 pt-1">
            <input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="地址 0x…" className={`${inputCls} w-full max-w-sm font-mono`} />
            <input value={newRemark} onChange={(e) => setNewRemark(e.target.value)} placeholder="备注" className={`${inputCls} w-40`} />
            <button className={btnCls}>添加</button>
          </form>
        </div>
      </Panel>

      <Panel title="每日入金统计（近 14 天，UTC）">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-white/40">
                <th className="p-2 font-normal">日期</th>
                <th className="p-2 text-right font-normal">节点认购 (USDT)</th>
                <th className="p-2 text-right font-normal">闪兑实付 (USDT)</th>
                <th className="p-2 text-right font-normal">合计 (USDT)</th>
                <th className="p-2 text-right font-normal">笔数</th>
              </tr>
            </thead>
            <tbody>
              {(data?.dailyInflow || []).map((row: any) => (
                <tr key={row.date} className="border-t border-white/10">
                  <td className="p-2">{row.date}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.nodeUsdt, 2)}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row.swapUsdt, 2)}</td>
                  <td className="p-2 text-right tabular-nums text-green-300">{fmt(row.totalUsdt, 2)}</td>
                  <td className="p-2 text-right text-white/50">{row.nodeCount + row.swapCount}</td>
                </tr>
              ))}
              {data && !data.dailyInflow.length && <tr><td colSpan={5} className="p-6 text-center text-white/30">近 14 天无入金</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
