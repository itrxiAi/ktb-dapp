"use client";

import React from "react";
import { Panel, StatCard, fmt } from "./common";

export default function OverviewTab({ overview, nodeSummary, keeper }: { overview: any; nodeSummary: any; keeper: any }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="用户数" value={overview?.users || 0} />
        <StatCard label="总质押" value={`${fmt(overview?.totalStaked)} KTB`} />
        <StatCard label="节点投入" value={`${fmt(nodeSummary?.investUsdt)} USDT`} />
        <StatCard label="提现钱包 KTB" value={fmt(keeper?.withdrawWalletKtb)} />
      </div>
      <Panel title="团队等级分布">
        <div className="flex flex-wrap gap-2">
          {(Array.isArray(overview?.data) ? overview.data : Array.isArray(overview) ? overview : []).map((row: any) => (
            <span key={row.level} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
              <span className="text-blue-300">T{row.level}</span>
              <span className="ml-2 text-white/70">{row.count} 人</span>
            </span>
          ))}
        </div>
      </Panel>
      <Panel title="奖励发放汇总（按类型）">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[35rem] text-sm">
            <thead><tr className="border-b border-white/10"><th className="p-2 text-left font-normal text-white/40">类型</th><th className="p-2 text-left font-normal text-white/40">资产</th><th className="p-2 text-right font-normal text-white/40">数量</th><th className="p-2 text-right font-normal text-white/40">折合 USDT</th></tr></thead>
            <tbody>
              {(overview?.rewards || []).map((row: any) => (
                <tr key={`${row.source_type}:${row.asset}`} className="border-t border-white/10">
                  <td className="p-2">{row.source_type}</td>
                  <td className="p-2">{row.asset}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row._sum?.amount)}</td>
                  <td className="p-2 text-right tabular-nums">{fmt(row._sum?.amount_usdt)}</td>
                </tr>
              ))}
              {!(overview?.rewards || []).length && <tr><td colSpan={4} className="p-6 text-center text-white/30">暂无数据</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="提现汇总（按状态）">
        <div className="flex flex-wrap gap-2">
          {(overview?.withdrawals || []).map((row: any) => (
            <span key={row.status} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
              <span className="text-yellow-300">{row.status}</span>
              <span className="ml-2 text-white/70">{row._count} 笔 / {fmt(row._sum?.amount)}</span>
            </span>
          ))}
        </div>
      </Panel>
      <Panel title="原始数据">
        <pre className="max-h-[26.25rem] overflow-auto text-xs text-white/60">{JSON.stringify(overview, null, 2)}</pre>
      </Panel>
    </div>
  );
}
