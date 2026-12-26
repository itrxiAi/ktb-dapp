"use client";

import React from "react";
import { Panel, dateTime, fmt, shortAddress } from "./common";

const tone = (status: string) =>
  status === "CONFIRMED" ? "text-green-400" : status === "FAILED" || status === "REFUSED" || status === "ABORT" ? "text-red-400" : "text-orange-300";

export default function WithdrawalsTab({ withdrawals }: { withdrawals: any[] }) {
  return (
    <Panel title="提现记录">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[53.75rem] text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-white/40">
              <th className="p-2 font-normal">时间</th><th className="p-2 font-normal">用户</th><th className="p-2 text-right font-normal">金额</th><th className="p-2 text-right font-normal">手续费</th><th className="p-2 font-normal">状态</th><th className="p-2 font-normal">交易哈希</th>
            </tr>
          </thead>
          <tbody>
            {withdrawals.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="p-2 text-xs text-white/60">{dateTime(row.created_at)}</td>
                <td className="p-2 font-mono text-xs">{<span title={row.from_address}>{shortAddress(row.from_address)}</span>}</td>
                <td className="p-2 text-right tabular-nums">{fmt(row.amount)} {row.token_type}</td>
                <td className="p-2 text-right tabular-nums text-white/60">{fmt(row.amount_fee)}</td>
                <td className={`p-2 text-xs ${tone(row.status)}`}>{row.status}</td>
                <td className="p-2 font-mono text-xs text-white/50">{row.tx_hash || "--"}</td>
              </tr>
            ))}
            {!withdrawals.length && <tr><td colSpan={6} className="p-6 text-center text-white/30">暂无提现记录</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
