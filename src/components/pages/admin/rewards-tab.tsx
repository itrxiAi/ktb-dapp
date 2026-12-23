"use client";

import React, { useState } from "react";
import { Panel, apiFetch, btnCls, inputCls } from "./common";

export default function RewardsTab({ token }: { token: string }) {
  const [adjAddress, setAdjAddress] = useState("");
  const [adjToken, setAdjToken] = useState("KTB");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjDirection, setAdjDirection] = useState<"credit" | "debit">("credit");
  const [adjNote, setAdjNote] = useState("");
  const [adjMsg, setAdjMsg] = useState("");
  const [adjLoading, setAdjLoading] = useState(false);

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.confirm(`确认${adjDirection === "credit" ? "补偿入账" : "扣减"} ${adjAmount} ${adjToken} → ${adjAddress}？`)) return;
    setAdjLoading(true);
    setAdjMsg("");
    try {
      const json = await apiFetch(token, "/api/admin/reward", {
        method: "POST",
        body: JSON.stringify({ action: adjDirection, address: adjAddress.trim(), tokenType: adjToken, amount: adjAmount, note: adjNote.trim() }),
      });
      setAdjMsg(`已入账 tx_flow#${json.data?.txFlowId}`);
    } catch (err) {
      setAdjMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAdjLoading(false);
    }
  };

  return (
    <Panel title="手动补偿 / 扣减">
      <form onSubmit={submitAdjust} className="grid max-w-xl gap-3">
        <div className="flex gap-2">
          <button type="button" onClick={() => setAdjDirection("credit")} className={`rounded-lg px-4 py-2 text-sm ${adjDirection === "credit" ? "bg-emerald-600" : "bg-white/10 text-white/60"}`}>补偿入账</button>
          <button type="button" onClick={() => setAdjDirection("debit")} className={`rounded-lg px-4 py-2 text-sm ${adjDirection === "debit" ? "bg-red-600" : "bg-white/10 text-white/60"}`}>扣减</button>
        </div>
        <input value={adjAddress} onChange={(e) => setAdjAddress(e.target.value)} placeholder="用户钱包地址 0x…" className={`${inputCls} font-mono`} />
        <div className="flex gap-2">
          <select value={adjToken} onChange={(e) => setAdjToken(e.target.value)} className={inputCls}>
            <option value="KTB">KTB</option>
            <option value="USDT">USDT</option>
          </select>
          <input value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} placeholder="数量" type="number" step="any" min="0" className={`${inputCls} flex-1`} />
        </div>
        <input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="备注（必填，如：补发 12-20 节点释放）" className={inputCls} />
        <button className={btnCls} disabled={adjLoading}>{adjLoading ? "提交中…" : "提交"}</button>
        {adjMsg && <div className="text-sm text-yellow-300">{adjMsg}</div>}
        <div className="text-xs text-white/30">直接增减用户链下余额并记一笔 tx_flow ADJUSTMENT，用于错漏补偿</div>
      </form>
    </Panel>
  );
}
