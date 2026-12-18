"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useAppKitAccount } from "@reown/appkit/react";

function fmt(value: unknown, digits = 4) {
  const n = Number(value?.toString() || 0);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : "0";
}

export default function EarningsPage() {
  const t = useTranslations("earnings");
  const common = useTranslations("common");
  const { address, isConnected } = useAppKitAccount();
  const [earnings, setEarnings] = useState<any>(null);
  const [flows, setFlows] = useState<any[]>([]);
  const [filter, setFilter] = useState("ALL");

  useEffect(() => {
    if (!address) return;
    Promise.all([
      fetch("/api/user/earnings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) }),
      fetch("/api/user/flows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, take: 100 }) }),
    ]).then(async ([earningRes, flowRes]) => {
      if (earningRes.ok) setEarnings((await earningRes.json()).data);
      if (flowRes.ok) setFlows((await flowRes.json()).data || []);
    }).catch(console.error);
  }, [address]);

  const generationTotal = useMemo(() => (earnings?.generation || []).reduce((sum: number, row: any) => sum + Number(row.amount?.toString() || 0), 0), [earnings]);
  const teamTotal = useMemo(() => (earnings?.team || []).reduce((sum: number, row: any) => sum + Number(row.amount?.toString() || 0), 0), [earnings]);
  const dividendTotal = useMemo(() => (earnings?.node_dividend || []).reduce((sum: number, row: any) => sum + Number(row.amount?.toString() || 0), 0), [earnings]);
  const filtered = filter === "ALL" ? flows : flows.filter((row) => row.source_type === filter);

  return (
    <div className="min-h-screen bg-black px-4 pb-24 pt-24 text-white">
      <div className="mx-auto max-w-6xl space-y-6">
        <section className="rounded-2xl border border-yellow-900 bg-gradient-to-br from-yellow-950 to-black p-6">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="mt-2 text-gray-300">{t("subtitle")}</p>
        </section>

        {!isConnected ? <div className="rounded-2xl border border-gray-800 bg-gray-950 p-8 text-center text-gray-400">{t("connectFirst")}</div> : (
          <>
            <section className="grid gap-3 md:grid-cols-5">
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("staticReward")}</div><div className="mt-1 text-xl font-bold">{fmt(earnings?.static?.amount)} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("generationReward")}</div><div className="mt-1 text-xl font-bold">{fmt(generationTotal)} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("teamReward")}</div><div className="mt-1 text-xl font-bold">{fmt(teamTotal)} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("nodeRelease")}</div><div className="mt-1 text-xl font-bold">{fmt(earnings?.node_release?.amount)} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("nodeDividend")}</div><div className="mt-1 text-xl font-bold">{fmt(dividendTotal)} USDT</div></div>
            </section>

            <section className="rounded-2xl border border-gray-800 bg-gray-950 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{t("records")}</h2>
                <select value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-lg border border-gray-700 bg-black px-3 py-2 text-sm">
                  <option value="ALL">ALL</option><option value="GENERATION">GENERATION</option><option value="TEAM">TEAM</option><option value="NODE_DIVIDEND">NODE_DIVIDEND</option>
                </select>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="text-gray-400"><tr><th className="p-2 text-left">{t("time")}</th><th className="p-2 text-left">{t("type")}</th><th className="p-2 text-left">{t("source")}</th><th className="p-2 text-right">{t("amount")}</th><th className="p-2 text-right">{t("valueUsdt")}</th><th className="p-2 text-left">{t("status")}</th><th className="p-2 text-left">TX</th></tr></thead>
                  <tbody>
                    {filtered.length ? filtered.map((row) => (
                      <tr key={row.id} className="border-t border-gray-800">
                        <td className="p-2">{new Date(row.created_at).toLocaleString()}</td>
                        <td className="p-2">{row.source_type}{row.generation ? ` G${row.generation}` : ""}{row.team_level ? ` T${row.team_level}` : ""}</td>
                        <td className="p-2 font-mono">{row.from_address ? `${row.from_address.slice(0, 8)}...${row.from_address.slice(-6)}` : "--"}</td>
                        <td className="p-2 text-right">{fmt(row.amount)} {row.asset || "KTB"}</td>
                        <td className="p-2 text-right">{fmt(row.amount_usdt)}</td>
                        <td className="p-2">{row.status}</td>
                        <td className="p-2 font-mono text-xs">{row.tx_hash ? `${row.tx_hash.slice(0, 10)}...` : "--"}</td>
                      </tr>
                    )) : <tr><td colSpan={7} className="p-6 text-center text-gray-500">{common("noData")}</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
