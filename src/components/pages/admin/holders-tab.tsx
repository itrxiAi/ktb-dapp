"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Panel, CopyableAddress, apiFetch, btnGhostCls, fmt } from "./common";

export default function HoldersTab({ token }: { token: string }) {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch(token, "/api/admin/holders?limit=30");
      setRows(json.data || []);
      setTotal(json.total || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  return (
    <Panel
      title="监控面板 · 链上 KTB 持仓 Top30"
      action={<button onClick={() => void load()} className={btnGhostCls}>{loading ? "刷新中…" : "刷新"}</button>}
    >
      {error && <div className="text-sm text-red-400">{error}</div>}
      <div className="text-xs text-white/40">共 {total} 个持仓地址（holderSync 每分钟同步）</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[35rem] text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-white/40">
              <th className="w-10 p-2 font-normal">#</th>
              <th className="p-2 font-normal">地址</th>
              <th className="p-2 text-right font-normal">KTB 余额</th>
              <th className="p-2 text-right font-normal">更新时间</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.address} className="border-t border-white/10">
                <td className="p-2 text-white/40">{row.rank}</td>
                <td className="p-2"><CopyableAddress address={row.address} className="max-w-[23.75rem]" /></td>
                <td className="p-2 text-right tabular-nums text-yellow-300">{fmt(row.balance)}</td>
                <td className="p-2 text-right text-xs text-white/40">{new Date(row.updatedAt).toLocaleString()}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="p-6 text-center text-white/30">暂无数据</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
