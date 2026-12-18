"use client";

import { useEffect, useState } from "react";

function fmt(value: unknown, digits = 4) {
  const n = Number(value?.toString() || 0);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : "0";
}

export default function AdminPage() {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState<any>(null);
  const [configs, setConfigs] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [keeper, setKeeper] = useState<any>(null);
  const [configKey, setConfigKey] = useState("");
  const [configValue, setConfigValue] = useState("");
  const [taskFunc, setTaskFunc] = useState("indexer");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setToken(localStorage.getItem("ktb_admin_token") || "");
  }, []);

  async function api(path: string, options: RequestInit = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error || json.message || "request failed");
    return json;
  }

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password, type: "account" }) });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message || "login failed");
      localStorage.setItem("ktb_admin_token", json.token);
      setToken(json.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function load() {
    if (!token) return;
    setError("");
    try {
      const [stat, cfg, wd, usr, kp] = await Promise.all([
        api("/api/admin/statistic"),
        api("/api/admin/config"),
        api("/api/admin/withdrawals"),
        api("/api/admin/users"),
        api("/api/admin/keeper"),
      ]);
      setOverview(stat);
      setConfigs(cfg.data || []);
      setWithdrawals(wd.data || []);
      setUsers(usr.data || []);
      setKeeper(kp.data || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    load().catch(console.error);
  }, [token]);

  async function saveConfig(event: React.FormEvent) {
    event.preventDefault();
    try {
      await api("/api/admin/config", { method: "POST", body: JSON.stringify({ key: configKey, value: configValue }) });
      setResult(`saved ${configKey}`);
      await load();
    } catch (err) {
      setResult(err instanceof Error ? err.message : String(err));
    }
  }

  async function runTask(func = taskFunc) {
    try {
      const json = await api("/api/admin/task", { method: "POST", body: JSON.stringify({ func }) });
      setResult(JSON.stringify(json.data, null, 2));
      await load();
    } catch (err) {
      setResult(err instanceof Error ? err.message : String(err));
    }
  }

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4 text-white">
        <form onSubmit={login} className="w-full max-w-sm rounded-2xl border border-gray-800 bg-gray-950 p-6">
          <h1 className="text-2xl font-bold">KTB Admin</h1>
          <input value={username} onChange={(event) => setUsername(event.target.value)} className="mt-5 w-full rounded-lg border border-gray-700 bg-black px-4 py-3" placeholder="username" />
          <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" className="mt-3 w-full rounded-lg border border-gray-700 bg-black px-4 py-3" placeholder="password" />
          <button className="mt-4 w-full rounded-lg bg-blue-600 py-3 font-semibold">Login</button>
          {error && <div className="mt-3 text-sm text-red-400">{error}</div>}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black px-4 pb-16 pt-24 text-white">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">KTB Admin</h1>
          <div className="flex gap-2">
            <button onClick={load} className="rounded-lg bg-gray-800 px-4 py-2">Refresh</button>
            <button onClick={() => { localStorage.removeItem("ktb_admin_token"); setToken(""); }} className="rounded-lg bg-red-700 px-4 py-2">Logout</button>
          </div>
        </div>
        {error && <div className="rounded-lg border border-red-800 bg-red-950/40 p-3 text-red-300">{error}</div>}
        <div className="flex flex-wrap gap-2">
          {["overview", "config", "withdrawals", "users", "tasks"].map((item) => <button key={item} onClick={() => setTab(item)} className={`rounded-lg px-4 py-2 capitalize ${tab === item ? "bg-blue-600" : "bg-gray-800"}`}>{item}</button>)}
        </div>

        {tab === "overview" && (
          <div className="grid gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">Users</div><div className="text-2xl font-bold">{overview?.users || 0}</div></div>
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">Total staked</div><div className="text-2xl font-bold">{fmt(overview?.totalStaked)} KTB</div></div>
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">Staking funding</div><div className="text-2xl font-bold">{fmt(keeper?.stakingRewardPoolKtb)} KTB</div></div>
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">Withdraw wallet KTB</div><div className="text-2xl font-bold">{fmt(keeper?.withdrawWalletKtb)} KTB</div></div>
            <pre className="overflow-auto rounded-xl border border-gray-800 bg-gray-950 p-4 text-xs md:col-span-4">{JSON.stringify(overview, null, 2)}</pre>
          </div>
        )}

        {tab === "config" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form onSubmit={saveConfig} className="rounded-xl border border-gray-800 bg-gray-950 p-5">
              <h2 className="text-xl font-semibold">Set config</h2>
              <input value={configKey} onChange={(event) => setConfigKey(event.target.value)} placeholder="CONFIG_KEY" className="mt-4 w-full rounded-lg border border-gray-700 bg-black px-4 py-3 font-mono" />
              <input value={configValue} onChange={(event) => setConfigValue(event.target.value)} placeholder="value" className="mt-3 w-full rounded-lg border border-gray-700 bg-black px-4 py-3 font-mono" />
              <button className="mt-4 rounded-lg bg-blue-600 px-5 py-2 font-semibold">Save</button>
            </form>
            <div className="max-h-[560px] overflow-auto rounded-xl border border-gray-800 bg-gray-950 p-5">
              {configs.map((row) => <div key={row.key} className="border-b border-gray-900 py-2 text-sm"><div className="font-mono text-blue-300">{row.key}</div><div className="break-all font-mono text-gray-400">{row.value}</div></div>)}
            </div>
          </div>
        )}

        {tab === "withdrawals" && (
          <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-950 p-5">
            <table className="w-full min-w-[860px] text-sm"><thead className="text-gray-400"><tr><th className="p-2 text-left">Time</th><th className="p-2 text-left">User</th><th className="p-2 text-right">Amount</th><th className="p-2 text-right">Fee</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Hash</th></tr></thead><tbody>
              {withdrawals.map((row) => <tr key={row.id} className="border-t border-gray-800"><td className="p-2">{new Date(row.created_at).toLocaleString()}</td><td className="p-2 font-mono">{row.from_address.slice(0, 10)}...</td><td className="p-2 text-right">{fmt(row.amount)} {row.token_type}</td><td className="p-2 text-right">{fmt(row.amount_fee)}</td><td className="p-2">{row.status}</td><td className="p-2 font-mono text-xs">{row.tx_hash || "--"}</td></tr>)}
            </tbody></table>
          </div>
        )}

        {tab === "users" && (
          <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-950 p-5">
            <table className="w-full min-w-[860px] text-sm"><thead className="text-gray-400"><tr><th className="p-2 text-left">Address</th><th className="p-2 text-left">Level</th><th className="p-2 text-right">KTB</th><th className="p-2 text-right">USDT</th><th className="p-2 text-left">Valid</th><th className="p-2 text-left">Created</th></tr></thead><tbody>
              {users.map((row) => <tr key={row.address} className="border-t border-gray-800"><td className="p-2 font-mono">{row.address}</td><td className="p-2">T{row.team_level}</td><td className="p-2 text-right">{fmt(row.balance?.token_points)}</td><td className="p-2 text-right">{fmt(row.balance?.usdt_points)}</td><td className="p-2">{row.is_valid ? "yes" : "no"}</td><td className="p-2">{new Date(row.created_at).toLocaleDateString()}</td></tr>)}
            </tbody></table>
          </div>
        )}

        {tab === "tasks" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-5">
              <h2 className="text-xl font-semibold">Run task</h2>
              <select value={taskFunc} onChange={(event) => setTaskFunc(event.target.value)} className="mt-4 w-full rounded-lg border border-gray-700 bg-black px-4 py-3">
                {['indexer','tokenPrice','nodeRelease','performanceSnapshot','rewardSettlement','settlement','withdrawalSending','withdrawalConfirmations','reconcileStake','poolDeflation','taxConversion','rewardFundingWatch'].map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <button onClick={() => runTask()} className="mt-4 rounded-lg bg-blue-600 px-5 py-2 font-semibold">Run</button>
              <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
                <button onClick={() => runTask('settlement')} className="rounded bg-emerald-700 py-2">Daily settlement</button>
                <button onClick={() => runTask('rewardFundingWatch')} className="rounded bg-yellow-700 py-2">Funding watch</button>
              </div>
            </div>
            <pre className="max-h-[520px] overflow-auto rounded-xl border border-gray-800 bg-gray-950 p-5 text-xs">{result || "No task output"}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
