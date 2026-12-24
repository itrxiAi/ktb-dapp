"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Panel, apiFetch, btnCls, btnGhostCls, inputCls } from "./common";

const LOCALES = ["zh-HK", "zh-TW", "en", "ja", "ko", "de", "fr", "ms", "hi", "vi"];

type NoticeRow = {
  id: number;
  index: number;
  locale: string;
  title: string;
  content: string;
  picture: string;
  display: boolean;
  createdAt: string;
};

export default function NoticesTab({ token }: { token: string }) {
  const [rows, setRows] = useState<NoticeRow[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<Partial<NoticeRow> & { id?: number }>({ locale: "zh-HK", display: true });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch(token, "/api/admin/notices");
      setRows(json.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    try {
      if (editing.id) {
        await apiFetch(token, "/api/admin/notices", { method: "PATCH", body: JSON.stringify(editing) });
        setMsg(`已更新 #${editing.id}`);
      } else {
        await apiFetch(token, "/api/admin/notices", { method: "POST", body: JSON.stringify(editing) });
        setMsg("已创建");
      }
      setEditing({ locale: "zh-HK", display: true });
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleDisplay = async (row: NoticeRow) => {
    try {
      await apiFetch(token, "/api/admin/notices", { method: "PATCH", body: JSON.stringify({ id: row.id, display: !row.display }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const remove = async (row: NoticeRow) => {
    if (!window.confirm(`确认删除公告 #${row.id}「${row.title}」？`)) return;
    try {
      await apiFetch(token, `/api/admin/notices?id=${row.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <Panel title={editing.id ? `编辑公告 #${editing.id}` : "新建公告"}>
        <form onSubmit={save} className="grid max-w-2xl gap-3">
          <div className="flex flex-wrap gap-2">
            <select value={editing.locale || "zh-HK"} onChange={(e) => setEditing((v) => ({ ...v, locale: e.target.value }))} className={inputCls}>
              {LOCALES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <input value={editing.index ?? ""} onChange={(e) => setEditing((v) => ({ ...v, index: e.target.value === "" ? undefined : Number(e.target.value) } as any))} placeholder="排序（小的在前）" type="number" className={`${inputCls} w-40`} />
            <label className="flex items-center gap-2 text-sm text-white/60">
              <input type="checkbox" checked={editing.display !== false} onChange={(e) => setEditing((v) => ({ ...v, display: e.target.checked }))} />
              上架
            </label>
          </div>
          <input value={editing.title || ""} onChange={(e) => setEditing((v) => ({ ...v, title: e.target.value }))} placeholder="标题" className={inputCls} />
          <input value={editing.picture || ""} onChange={(e) => setEditing((v) => ({ ...v, picture: e.target.value }))} placeholder="配图路径（可空，默认 /static/ktb/2.webp）" className={`${inputCls} font-mono text-xs`} />
          <textarea value={editing.content || ""} onChange={(e) => setEditing((v) => ({ ...v, content: e.target.value }))} placeholder="正文" rows={5} className={`${inputCls} w-full`} />
          <div className="flex gap-2">
            <button className={btnCls}>{editing.id ? "保存" : "创建"}</button>
            {editing.id && <button type="button" onClick={() => setEditing({ locale: "zh-HK", display: true })} className={btnGhostCls}>取消编辑</button>}
          </div>
          {msg && <div className="text-sm text-yellow-300">{msg}</div>}
        </form>
        <div className="text-xs text-white/30">说明：公告按语言发布，前台只展示与当前界面语言一致且已上架的公告；该语言没有任何后台公告时回退到内置参考文案。</div>
      </Panel>

      <Panel title="公告列表" action={<button onClick={() => void load()} className={btnGhostCls}>{loading ? "刷新中…" : "刷新"}</button>}>
        {error && <div className="text-sm text-red-400">{error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[53.75rem] text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-white/40">
                <th className="p-2 font-normal">#</th><th className="p-2 font-normal">语言</th><th className="p-2 font-normal">排序</th><th className="p-2 font-normal">标题</th><th className="p-2 font-normal">状态</th><th className="p-2 font-normal">创建时间</th><th className="p-2 font-normal">操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-white/10">
                  <td className="p-2 text-white/40">{row.id}</td>
                  <td className="p-2">{row.locale}</td>
                  <td className="p-2">{row.index}</td>
                  <td className="max-w-[20rem] truncate p-2">{row.title}</td>
                  <td className="p-2">{row.display ? <span className="text-green-400">已上架</span> : <span className="text-white/40">已下架</span>}</td>
                  <td className="p-2 text-xs text-white/50">{new Date(row.createdAt).toLocaleString()}</td>
                  <td className="p-2">
                    <div className="flex gap-1">
                      <button onClick={() => setEditing(row)} className={btnGhostCls}>编辑</button>
                      <button onClick={() => void toggleDisplay(row)} className={btnGhostCls}>{row.display ? "下架" : "上架"}</button>
                      <button onClick={() => void remove(row)} className="rounded bg-red-700/70 px-2 py-1 text-xs hover:bg-red-600">删除</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={7} className="p-6 text-center text-white/30">暂无公告，前台展示内置文案</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
