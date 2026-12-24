"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useAppKitAccount } from "@reown/appkit/react";

function fmt(value: unknown, digits = 4) {
  const n = Number(value?.toString() || 0);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : "0";
}

type EarningsSummary = {
  static?: { amount?: unknown };
  generation?: Array<{ amount?: unknown }>;
  team?: Array<{ amount?: unknown }>;
  node_dividend?: Array<{ amount?: unknown }>;
  node_release?: { amount?: unknown };
};

type EarningRecord = {
  id: string;
  created_at: string;
  source_type: string;
  generation?: number | null;
  from_address?: string | null;
  amount?: unknown;
  amount_usdt?: unknown;
  asset?: string;
  status?: string;
  tx_hash?: string | null;
};

export default function EarningsPage() {
  const t = useTranslations("earnings");
  const common = useTranslations("common");
  const errorText = useTranslations("errors");
  const { address, isConnected } = useAppKitAccount();
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [records, setRecords] = useState<EarningRecord[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!address) {
      setEarnings(null);
      setRecords([]);
      setLoadFailed(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadFailed(false);
      setEarnings(null);
      setRecords([]);
      try {
        const [earningRes, recordsRes] = await Promise.all([
          fetch("/api/user/earnings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) }),
          fetch("/api/user/earning-records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, take: 100 }) }),
        ]);
        if (!earningRes.ok || !recordsRes.ok) throw new Error("Failed to load earnings");
        const [earningJson, recordsJson] = await Promise.all([earningRes.json(), recordsRes.json()]);
        if (cancelled) return;
        setEarnings(earningJson.data || null);
        setRecords(Array.isArray(recordsJson.data) ? recordsJson.data : []);
      } catch (error) {
        console.error(error);
        if (!cancelled) {
          setEarnings(null);
          setRecords([]);
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [address]);

  const generationTotal = useMemo(() => (earnings?.generation || []).reduce((sum: number, row: any) => sum + Number(row.amount?.toString() || 0), 0), [earnings]);
  const teamTotal = useMemo(() => (earnings?.team || []).reduce((sum: number, row: any) => sum + Number(row.amount?.toString() || 0), 0), [earnings]);
  const dividendTotal = useMemo(() => (earnings?.node_dividend || []).reduce((sum: number, row: any) => sum + Number(row.amount?.toString() || 0), 0), [earnings]);
  const filtered = filter === "ALL" ? records : records.filter((row) => row.source_type === filter);
  const typeLabels: Record<string, string> = {
    STATIC: t("staticReward"),
    GENERATION: t("generationReward"),
    TEAM: t("teamReward"),
    NODE_RELEASE: t("nodeRelease"),
    NODE_DIVIDEND: t("nodeDividend"),
  };

  return (
    <div className="mx-auto min-h-screen w-full max-w-[26.875rem] bg-black px-4 pb-24 pt-24 text-white">
      <div className="mx-auto max-w-6xl space-y-6">
        <section className="rounded-2xl border border-yellow-900 bg-gradient-to-br from-yellow-950 to-black p-6">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="mt-2 text-gray-300">{t("subtitle")}</p>
        </section>

        {!isConnected ? <div className="rounded-2xl border border-gray-800 bg-gray-950 p-8 text-center text-gray-400">{t("connectFirst")}</div> : (
          <>
            <section className="grid gap-3 md:grid-cols-5">
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("staticReward")}</div><div className="mt-1 text-xl font-bold">{earnings ? fmt(earnings.static?.amount) : "--"} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("generationReward")}</div><div className="mt-1 text-xl font-bold">{earnings ? fmt(generationTotal) : "--"} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("teamReward")}</div><div className="mt-1 text-xl font-bold">{earnings ? fmt(teamTotal) : "--"} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("nodeRelease")}</div><div className="mt-1 text-xl font-bold">{earnings ? fmt(earnings.node_release?.amount) : "--"} KTB</div></div>
              <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4"><div className="text-xs text-gray-400">{t("nodeDividend")}</div><div className="mt-1 text-xl font-bold">{earnings ? fmt(dividendTotal) : "--"} USDT</div></div>
            </section>

            <section className="rounded-2xl border border-gray-800 bg-gray-950 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{t("records")}</h2>
                <select value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-lg border border-gray-700 bg-black px-3 py-2 text-sm">
                  <option value="ALL">ALL</option>
                  <option value="STATIC">{t("staticReward")}</option>
                  <option value="GENERATION">{t("generationReward")}</option>
                  <option value="TEAM">{t("teamReward")}</option>
                  <option value="NODE_RELEASE">{t("nodeRelease")}</option>
                  <option value="NODE_DIVIDEND">{t("nodeDividend")}</option>
                </select>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[53.75rem] text-sm">
                  <thead className="text-gray-400"><tr><th className="p-2 text-left">{t("time")}</th><th className="p-2 text-left">{t("type")}</th><th className="p-2 text-left">{t("source")}</th><th className="p-2 text-right">{t("amount")}</th><th className="p-2 text-right">{t("valueUsdt")}</th><th className="p-2 text-left">{t("status")}</th><th className="p-2 text-left">TX</th></tr></thead>
                  <tbody>
                    {filtered.length ? filtered.map((row) => (
                      <tr key={row.id} className="border-t border-gray-800">
                        <td className="p-2">{new Date(row.created_at).toLocaleString()}</td>
                        <td className="p-2">{typeLabels[row.source_type] || row.source_type}{row.generation ? ` G${row.generation}` : ""}</td>
                        <td className="p-2 font-mono">{row.from_address ? `${row.from_address.slice(0, 8)}...${row.from_address.slice(-6)}` : "--"}</td>
                        <td className="p-2 text-right">{fmt(row.amount)} {row.asset || "KTB"}</td>
                        <td className="p-2 text-right">{row.amount_usdt == null ? "--" : fmt(row.amount_usdt)}</td>
                        <td className="p-2">{row.status || "--"}</td>
                        <td className="p-2 font-mono text-xs">{row.tx_hash ? `${row.tx_hash.slice(0, 10)}...` : "--"}</td>
                      </tr>
                    )) : <tr><td colSpan={7} className="p-6 text-center text-gray-500">{loading ? common("loading") : loadFailed ? errorText("OPERATION_FAILED") : common("noData")}</td></tr>}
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
