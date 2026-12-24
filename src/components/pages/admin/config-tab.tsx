"use client";

import React, { useState } from "react";
import { Panel, apiFetch, btnCls, inputCls } from "./common";

export default function ConfigTab({ token, configs, onSaved }: { token: string; configs: any[]; onSaved: () => Promise<void> | void }) {
  const [configKey, setConfigKey] = useState("");
  const [configValue, setConfigValue] = useState("");
  const [result, setResult] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(token, "/api/admin/config", { method: "POST", body: JSON.stringify({ key: configKey, value: configValue }) });
      setResult(`已保存 ${configKey}`);
      await onSaved();
    } catch (err) {
      setResult(err instanceof Error ? err.message : String(err));
    }
  };

  const editRow = (row: any) => {
    setConfigKey(row.key);
    setConfigValue(row.value);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="设置配置">
        <form onSubmit={save} className="grid gap-3">
          <input value={configKey} onChange={(e) => setConfigKey(e.target.value)} placeholder="CONFIG_KEY" className={`${inputCls} font-mono`} />
          <textarea value={configValue} onChange={(e) => setConfigValue(e.target.value)} placeholder="value" rows={4} className={`${inputCls} font-mono`} />
          <button className={btnCls}>保存</button>
          {result && <div className="text-sm text-yellow-300">{result}</div>}
        </form>
      </Panel>
      <Panel title="当前配置">
        <div className="max-h-[35rem] overflow-auto">
          {configs.map((row) => (
            <div key={row.key} onClick={() => editRow(row)} className="cursor-pointer border-b border-white/10 py-2 text-sm hover:bg-white/5">
              <div className="font-mono text-blue-300">{row.key}</div>
              <div className="break-all font-mono text-xs text-white/40">{row.value}</div>
            </div>
          ))}
          {!configs.length && <div className="py-6 text-center text-white/30">暂无配置</div>}
        </div>
      </Panel>
    </div>
  );
}
