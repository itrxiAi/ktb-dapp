"use client";

import React, { useState } from "react";
import { Panel, CopyableAddress, apiFetch, btnCls, fmt, inputCls } from "./common";

export default function UsersTab({ token, onOpenUserNodes }: { token: string; onOpenUserNodes: (address: string) => void }) {
  const [userSearch, setUserSearch] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [expandedUser, setExpandedUser] = useState<string | null>(null);

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch(token, `/api/admin/users?search=${encodeURIComponent(userSearch.trim().toLowerCase())}`);
      setUsers(json.data || []);
      setTotal(json.total || 0);
      setExpandedUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const toggleBan = async (address: string, ban: boolean) => {
    const action = ban ? "禁止该用户提现" : "恢复该用户提现";
    if (!window.confirm(`确认${action}？\n${address}`)) return;
    try {
      await apiFetch(token, `/api/admin/users`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, ban }),
      });
      setUsers((prev) => prev.map((u) => (u.address === address ? { ...u, blacklist: ban ? true : null } : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Panel title="用户列表">
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="按地址搜索（留空=最新 200 条）" className={`${inputCls} w-full max-w-md font-mono`} />
        <button className={btnCls} disabled={loading}>{loading ? "查询中…" : "查询"}</button>
        {total > 0 && <span className="self-center text-xs text-white/40">共 {total} 用户，显示 {users.length} 条</span>}
      </form>
      {error && <div className="text-sm text-red-400">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[65.625rem] text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-white/40">
              <th className="p-2 font-normal">地址</th><th className="p-2 font-normal">直推上级</th><th className="p-2 font-normal">直推人数</th><th className="p-2 font-normal">等级</th><th className="p-2 text-right font-normal">KTB</th><th className="p-2 text-right font-normal">USDT</th><th className="p-2 font-normal">状态</th><th className="p-2 font-normal">注册</th><th className="p-2 font-normal">操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map((row) => (
              <React.Fragment key={row.address}>
                <tr className="border-t border-white/10">
                  <td className="p-2"><CopyableAddress address={row.address} className="max-w-[18.75rem]" /></td>
                  <td className="p-2 font-mono text-xs text-white/50">{row.superior || "--"}</td>
                  <td className="p-2">
                    <button type="button" onClick={() => setExpandedUser(expandedUser === row.address ? null : row.address)} className="rounded bg-white/10 px-2 py-1 text-xs text-blue-300 hover:bg-white/20">
                      {row.directSubordinateCount || 0} 人
                    </button>
                  </td>
                  <td className="p-2">T{row.team_level}</td>
                  <td className="p-2 text-right tabular-nums text-yellow-300">{fmt(row.balance?.token_points)}</td>
                  <td className="p-2 text-right tabular-nums text-green-300">{fmt(row.balance?.usdt_points)}</td>
                  <td className="p-2">{row.blacklist ? <span className="text-red-400">禁提现</span> : row.is_valid ? <span className="text-green-400">有效</span> : <span className="text-white/40">未激活</span>}</td>
                  <td className="p-2 text-xs text-white/50">{new Date(row.created_at).toLocaleDateString()}</td>
                  <td className="p-2">
                    <button type="button" onClick={() => toggleBan(row.address, !row.blacklist)} className={row.blacklist ? "rounded bg-green-900/60 px-2 py-1 text-xs text-green-300 hover:bg-green-800/60" : "rounded bg-red-900/60 px-2 py-1 text-xs text-red-300 hover:bg-red-800/60"}>
                      {row.blacklist ? "恢复提现" : "禁止提现"}
                    </button>
                  </td>
                </tr>
                {expandedUser === row.address && (
                  <tr className="border-t border-white/10 bg-white/5">
                    <td colSpan={9} className="p-3">
                      <div className="grid gap-3 text-xs md:grid-cols-2">
                        <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                          <div className="mb-2 font-semibold text-white/60">直推上级</div>
                          <div className="break-all font-mono text-blue-300">{row.superior || "--"}</div>
                          <button type="button" onClick={() => onOpenUserNodes(row.address)} className="mt-3 rounded bg-blue-700 px-2 py-1 text-xs text-white hover:bg-blue-600">
                            查看节点认购
                          </button>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                          <div className="mb-2 font-semibold text-white/60">直推下级（{row.directSubordinateCount || 0}）</div>
                          {row.directSubordinates?.length ? (
                            <div className="space-y-2">
                              {row.directSubordinates.map((child: any) => (
                                <div key={child.address} className="flex flex-wrap items-center justify-between gap-2 rounded bg-black/40 px-2 py-1">
                                  <span className="break-all font-mono text-blue-300">{child.address}</span>
                                  <span className="text-white/40">T{child.team_level} · {child.is_valid ? "有效" : "未激活"}</span>
                                </div>
                              ))}
                            </div>
                          ) : <div className="text-white/30">无直推下级</div>}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {!users.length && <tr><td colSpan={9} className="p-6 text-center text-white/30">点击查询加载用户</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="text-xs text-white/30">提示：「数据查询」tab 可看祖先链 / 业绩快照 / 收益流水</div>
    </Panel>
  );
}
