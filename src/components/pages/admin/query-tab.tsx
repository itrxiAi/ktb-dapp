"use client";

import React, { useCallback, useState } from "react";
import { Panel, Row, CopyableAddress, apiFetch, btnCls, btnGhostCls, fmt, inputCls, shortAddress, yesterdayUtc } from "./common";

/* ─── 业绩树节点 ──────────────────────────────────────────── */

function TreeNode({ token, address, depth }: { token: string; address: string; depth: number }) {
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<any>(null);
  const [children, setChildren] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch(token, `/api/admin/performance-tree?address=${encodeURIComponent(address)}`);
      setData(json.data);
      setChildren(json.data.children || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [token, address]);

  const toggle = async () => {
    if (!expanded && !data) await load();
    setExpanded((v) => !v);
  };

  return (
    <div style={{ marginLeft: depth === 0 ? 0 : "1.125rem" }}>
      <div
        onClick={toggle}
        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/10"
      >
        <span className="w-4 text-center text-white/40">{loading ? "…" : expanded ? "▾" : "▸"}</span>
        <span className="font-mono text-xs text-blue-300">{<span title={address}>{shortAddress(address)}</span>}</span>
        {data && (
          <>
            <span className="text-xs text-white/40">T{data.teamLevel}</span>
            <span className="text-xs text-yellow-300">团队业绩 {fmt(data.teamHoldingUsdt)} U</span>
            <span className="text-xs text-white/40">{data.directCount} 直推 / {data.teamSize} 团队</span>
          </>
        )}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
      {expanded && children.map((child) => (
        <TreeNode key={child.address} token={token} address={child.address} depth={depth + 1} />
      ))}
      {expanded && data && !children.length && (
        <div className="ml-10 py-1 text-xs text-white/30">无直推下级</div>
      )}
    </div>
  );
}

/* ─── 查询 Tab ────────────────────────────────────────────── */

export default function QueryTab({ token }: { token: string }) {
  // 用户详情
  const [detailWallet, setDetailWallet] = useState("");
  const [detail, setDetail] = useState<any>(null);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);

  // 收益流水
  const [ledgerWallet, setLedgerWallet] = useState("");
  const [ledgerDate, setLedgerDate] = useState(yesterdayUtc());
  const [ledger, setLedger] = useState<any>(null);
  const [ledgerError, setLedgerError] = useState("");
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // 业绩树
  const [treeWallet, setTreeWallet] = useState("");
  const [treeRoot, setTreeRoot] = useState("");

  const fetchDetail = async () => {
    if (!detailWallet.trim()) return;
    setDetailLoading(true);
    setDetailError("");
    setDetail(null);
    try {
      const json = await apiFetch(token, `/api/admin/user-detail?address=${encodeURIComponent(detailWallet.trim().toLowerCase())}`);
      setDetail(json.data);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : String(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const fetchLedger = async () => {
    if (!ledgerWallet.trim()) return;
    setLedgerLoading(true);
    setLedgerError("");
    setLedger(null);
    try {
      const json = await apiFetch(token, `/api/admin/earnings?address=${encodeURIComponent(ledgerWallet.trim().toLowerCase())}&date=${encodeURIComponent(ledgerDate)}`);
      setLedger(json.data);
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : String(err));
    } finally {
      setLedgerLoading(false);
    }
  };

  const statusTone = (status: string) =>
    status === "CONFIRMED" ? "text-green-400" : status === "REFUSED" || status === "FAILED" || status === "ABORT" ? "text-red-400" : "text-orange-300";

  return (
    <div className="space-y-6">
      {/* 用户详情查询 */}
      <Panel title="用户详情查询">
        <form
          onSubmit={(e) => { e.preventDefault(); void fetchDetail(); }}
          className="flex flex-wrap gap-2"
        >
          <input value={detailWallet} onChange={(e) => setDetailWallet(e.target.value)} placeholder="钱包地址 0x…" className={`${inputCls} w-full max-w-md font-mono`} />
          <button className={btnCls} disabled={detailLoading}>{detailLoading ? "查询中…" : "查询"}</button>
        </form>
        {detailError && <div className="text-sm text-red-400">{detailError}</div>}
        {detail && (
          <div className="space-y-3">
            <div className="grid gap-2 md:grid-cols-2">
              <Row label="地址"><CopyableAddress address={detail.user.address} /></Row>
              <Row label="直推上级"><span className="font-mono text-xs">{detail.user.superior || "--"}</span></Row>
              <Row label="团队等级">T{detail.user.teamLevel} · 深度 {detail.user.depth}</Row>
              <Row label="状态">
                {detail.user.blacklist ? <span className="text-red-400">已封禁</span> : detail.user.isValid ? <span className="text-green-400">有效</span> : <span className="text-white/50">未激活</span>}
              </Row>
              <Row label="团队规模">{detail.teamSize} 人 · 直推 {detail.directCount} 人</Row>
              <Row label="注册时间">{new Date(detail.user.createdAt).toLocaleString()}</Row>
              {detail.user.balance && (
                <Row label="账户余额">
                  <span className="text-yellow-300">{fmt(detail.user.balance.ktb)} KTB</span>
                  <span className="ml-2 text-green-300">{fmt(detail.user.balance.usdt)} USDT</span>
                  <span className="ml-2 text-white/40">质押中 {fmt(detail.user.balance.stakedKtb)} KTB</span>
                </Row>
              )}
            </div>
            {detail.ancestors.length > 0 && (
              <div>
                <div className="mb-1 text-xs uppercase tracking-wide text-white/40">推荐祖先链（root → 上级）</div>
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  {detail.ancestors.map((row: any, i: number) => (
                    <React.Fragment key={row.address}>
                      {i > 0 && <span className="text-white/30">→</span>}
                      <span className="rounded bg-white/10 px-2 py-1 font-mono text-blue-300">{<span title={row.address}>{shortAddress(row.address)}</span>}<span className="ml-1 text-white/40">T{row.teamLevel}</span></span>
                    </React.Fragment>
                  ))}
                  <span className="text-white/30">→</span>
                  <span className="rounded bg-blue-600/30 px-2 py-1 font-mono text-blue-200">{<span title={detail.user.address}>{shortAddress(detail.user.address)}</span>}</span>
                </div>
              </div>
            )}
            {detail.snapshot && (
              <div>
                <div className="mb-1 text-xs uppercase tracking-wide text-white/40">最新业绩快照（{detail.snapshot.date}）</div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded bg-white/10 px-2 py-1">个人持仓 {fmt(detail.snapshot.selfHoldingUsdt)} U</span>
                  <span className="rounded bg-white/10 px-2 py-1">团队持仓 {fmt(detail.snapshot.teamHoldingUsdt)} U</span>
                  <span className="rounded bg-white/10 px-2 py-1">质押 {fmt(detail.snapshot.selfStakeUsdt)} U</span>
                  <span className="rounded bg-white/10 px-2 py-1">节点 {fmt(detail.snapshot.selfNodeUsdt)} U</span>
                </div>
              </div>
            )}
            {detail.directInvitees.length > 0 && (
              <div>
                <div className="mb-1 text-xs uppercase tracking-wide text-white/40">直推列表（{detail.directInvitees.length}）</div>
                <div className="grid gap-1">
                  {detail.directInvitees.map((row: any) => (
                    <div key={row.address} className="flex items-center gap-2 rounded bg-black/30 px-2 py-1">
                      <CopyableAddress address={row.address} />
                      <span className="text-xs text-white/40">T{row.teamLevel}</span>
                      <span className={`text-xs ${row.isValid ? "text-green-400" : "text-white/40"}`}>{row.isValid ? "有效" : "未激活"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Panel>

      {/* 用户收益流水查询 */}
      <Panel title="用户收益流水查询（按 UTC 日）">
        <form
          onSubmit={(e) => { e.preventDefault(); void fetchLedger(); }}
          className="flex flex-wrap gap-2"
        >
          <input value={ledgerWallet} onChange={(e) => setLedgerWallet(e.target.value)} placeholder="钱包地址 0x…" className={`${inputCls} w-full max-w-md font-mono`} />
          <input type="date" value={ledgerDate} onChange={(e) => setLedgerDate(e.target.value)} className={inputCls} />
          <button className={btnCls} disabled={ledgerLoading}>{ledgerLoading ? "查询中…" : "查询"}</button>
        </form>
        {ledgerError && <div className="text-sm text-red-400">{ledgerError}</div>}
        {ledger && (
          <div className="space-y-3">
            <div className="text-sm text-white/60">{ledger.date} 共 {ledger.count} 条</div>
            {ledger.summary.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {ledger.summary.map((row: any) => (
                  <span key={`${row.sourceType}:${row.asset}`} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
                    <span className="text-blue-300">{row.sourceType}</span>
                    <span className="ml-2 text-yellow-300">{fmt(row.amount)} {row.asset}</span>
                    {row.amountUsdt > 0 && <span className="ml-1 text-white/40">≈{fmt(row.amountUsdt, 2)}U</span>}
                    <span className="ml-1 text-white/40">×{row.count}</span>
                  </span>
                ))}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[53.75rem] text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-white/40">
                    <th className="p-2 font-normal">时间</th><th className="p-2 font-normal">类型</th><th className="p-2 font-normal">来源</th><th className="p-2 text-right font-normal">数量</th><th className="p-2 text-right font-normal">折合U</th><th className="p-2 font-normal">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.entries.map((row: any) => (
                    <tr key={row.id} className="border-t border-white/10">
                      <td className="p-2 text-xs text-white/60">{new Date(row.time).toLocaleTimeString()}</td>
                      <td className="p-2">{row.sourceType}{row.generation != null ? ` G${row.generation}` : ""}</td>
                      <td className="p-2 font-mono text-xs text-white/50">{<span title={row.fromAddress}>{shortAddress(row.fromAddress)}</span>}</td>
                      <td className="p-2 text-right tabular-nums">{fmt(row.amount)} {row.asset}</td>
                      <td className="p-2 text-right tabular-nums text-white/60">{row.amountUsdt ? fmt(row.amountUsdt, 2) : "--"}</td>
                      <td className={`p-2 text-xs ${statusTone(row.status)}`}>{row.status}</td>
                    </tr>
                  ))}
                  {!ledger.entries.length && <tr><td colSpan={6} className="p-6 text-center text-white/30">当日无收益记录</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Panel>

      {/* 业绩树查询 */}
      <Panel title="业绩树查询">
        <form
          onSubmit={(e) => { e.preventDefault(); setTreeRoot(treeWallet.trim().toLowerCase()); }}
          className="flex flex-wrap gap-2"
        >
          <input value={treeWallet} onChange={(e) => setTreeWallet(e.target.value)} placeholder="根节点钱包地址 0x…" className={`${inputCls} w-full max-w-md font-mono`} />
          <button className={btnCls}>展开</button>
        </form>
        {treeRoot && (
          <div className="rounded-lg bg-black/30 p-2">
            <TreeNode token={token} address={treeRoot} depth={0} />
          </div>
        )}
        <div className="text-xs text-white/30">点击节点逐层展开直推下级；业绩数值取最近一次快照</div>
      </Panel>
    </div>
  );
}
