"use client";

import React, { useState } from "react";
import { Panel, apiFetch, btnCls, inputCls, yesterdayUtc } from "./common";

const TASKS = [
  "indexer", "tokenPrice", "nodeRelease", "stakeAccrual", "performanceSnapshot",
  "rewardSettlement", "settlement", "withdrawalSending", "withdrawalConfirmations",
  "reconcileStake", "poolDeflation", "taxConversion", "rewardFundingWatch", "holderSync",
];

export default function TasksTab({ token, onDone }: { token: string; onDone: () => Promise<void> | void }) {
  const [taskFunc, setTaskFunc] = useState("indexer");
  const [useDate, setUseDate] = useState(false);
  const [date, setDate] = useState(yesterdayUtc());
  const [result, setResult] = useState("");
  const [running, setRunning] = useState(false);

  const runTask = async (func = taskFunc) => {
    setRunning(true);
    setResult("");
    try {
      const body: Record<string, unknown> = { func };
      if (useDate && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const [y, m, d] = date.split("-").map(Number);
        body.year = y;
        body.month = m;
        body.day = d;
      }
      const json = await apiFetch(token, "/api/admin/task", { method: "POST", body: JSON.stringify(body) });
      setResult(JSON.stringify(json.data ?? json, null, 2));
      await onDone();
    } catch (err) {
      setResult(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="手动执行任务">
        <div className="grid gap-3">
          <select value={taskFunc} onChange={(e) => setTaskFunc(e.target.value)} className={inputCls}>
            {TASKS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <label className="flex flex-wrap items-center gap-2 text-sm text-white/60">
            <input type="checkbox" checked={useDate} onChange={(e) => setUseDate(e.target.checked)} />
            指定回补日期（UTC）
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={!useDate} className={`${inputCls} disabled:opacity-40`} />
          </label>
          <div className="text-xs text-white/30">
            nodeRelease / stakeAccrual / performanceSnapshot / rewardSettlement / settlement 支持日期回补；其余任务忽略日期
          </div>
          <button onClick={() => void runTask()} disabled={running} className={btnCls}>{running ? "执行中…" : "执行"}</button>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <button onClick={() => void runTask("settlement")} disabled={running} className="rounded bg-emerald-700 py-2 hover:bg-emerald-600 disabled:opacity-40">日结全流程</button>
            <button onClick={() => void runTask("rewardFundingWatch")} disabled={running} className="rounded bg-yellow-700 py-2 hover:bg-yellow-600 disabled:opacity-40">资金监控</button>
          </div>
        </div>
      </Panel>
      <Panel title="执行输出">
        <pre className="max-h-[520px] overflow-auto text-xs text-white/70">{result || "暂无输出"}</pre>
      </Panel>
    </div>
  );
}
