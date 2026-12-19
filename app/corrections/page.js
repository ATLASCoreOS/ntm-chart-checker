"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import NavBar from "@/components/NavBar";
import Footer from "@/components/Footer";
import Link from "next/link";
import { buildChain, editionDateOf } from "@/lib/correctionChain";
import { compareChartIds } from "@/lib/chartId";

const keyOf = (i) => `${i.weekYear}-${i.weekNumber}-${i.chart}-${i.nmNumber}`;
const CAP_OPTIONS = [12, 26, 52, 104];

// Group collected corrections by chart. A Small Craft folio entry ("5614") is
// listed sheet by sheet, since each sheet has its own correction history.
function computeGroups(items, charts) {
  const byChart = new Map();
  for (const entry of charts) {
    const own = items.filter((it) => it.entry === entry);
    const sheets = [...new Set(own.map((it) => it.chart))];
    for (const chart of sheets.length ? sheets : [entry]) {
      byChart.set(chart, own.filter((it) => it.chart === chart));
    }
  }
  return [...byChart.entries()]
    .sort(([a], [b]) => compareChartIds(a, b))
    .map(([chart, list]) => ({ chart, hadAny: list.length > 0, ...buildChain(list) }));
}

// Can we stop scanning? Only once every chart is traced back to its edition. A
// whole-folio entry never qualifies, as more sheets may turn up further back.
function allTraced(groups, charts) {
  const traced = new Set(groups.filter((g) => g.boundaryReached).map((g) => g.chart));
  return charts.every((c) => traced.has(c));
}

async function fetchWeek(w) {
  const url = `/api/corrections-log/week?year=${w.year}&week=${w.week}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      // try once more
    }
  }
  return { failed: w };
}

const weekLabel = (w) => `Wk ${String(w.week).padStart(2, "0")}/${String(w.year).slice(-2)}`;

export default function CorrectionsLogPage() {
  const [charts, setCharts] = useState([]);
  const [folioId, setFolioId] = useState(null);
  const [failedWeeks, setFailedWeeks] = useState([]);
  const [vesselName, setVesselName] = useState(null);
  const [names, setNames] = useState({});
  const [items, setItems] = useState([]);
  const [appliedSet, setAppliedSet] = useState(new Set());
  const [weeks, setWeeks] = useState([]);
  const [cap, setCap] = useState(26);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [outstandingOnly, setOutstandingOnly] = useState(false);
  const [error, setError] = useState(null);
  const [ready, setReady] = useState(false);
  const runId = useRef(0);

  useEffect(() => {
    (async () => {
      try {
        const getJson = async (url) => {
          const r = await fetch(url);
          if (!r.ok) throw new Error();
          return r.json();
        };
        const [folioRes, weeksRes] = await Promise.all([getJson("/api/folio"), getJson("/api/weeks")]);
        const active = (folioRes.folios || []).find((f) => f.id === folioRes.activeFolioId);
        // Applied marks are kept per vessel
        const appliedRes = active
          ? await getJson(`/api/applied?folioId=${encodeURIComponent(active.id)}`)
          : { applied: [] };
        setFolioId(active?.id || null);
        setCharts(active?.charts || []);
        setVesselName(active?.vesselName || null);
        setAppliedSet(new Set(appliedRes.applied || []));
        setWeeks(weeksRes.weeks || []);
      } catch {
        setError("Failed to load. Please retry.");
      } finally {
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (charts.length === 0) return;
    fetch(`/api/charts?nums=${charts.join(",")}`)
      .then((r) => r.json())
      .then((d) => d.names && setNames(d.names))
      .catch(() => {});
  }, [charts]);

  const scan = useCallback(async () => {
    if (charts.length === 0 || weeks.length === 0) return;
    const myRun = ++runId.current;
    setScanning(true);
    setError(null);
    setItems([]);
    setFailedWeeks([]);
    const target = weeks.slice(0, cap);
    setProgress({ done: 0, total: target.length });

    const collected = [];
    const BATCH = 3;
    for (let i = 0; i < target.length; i += BATCH) {
      if (runId.current !== myRun) return;
      const chunk = target.slice(i, i + BATCH);
      const res = await Promise.all(chunk.map(fetchWeek));
      if (runId.current !== myRun) return;
      for (const wk of res) {
        if (wk.failed) {
          setFailedWeeks((prev) => [...prev, wk.failed]);
          continue;
        }
        for (const it of wk.items || []) {
          collected.push({ ...it, weekYear: wk.weekYear, weekNumber: wk.weekNumber });
        }
      }
      setProgress({ done: Math.min(i + BATCH, target.length), total: target.length });
      setItems([...collected]);

      if (allTraced(computeGroups(collected, charts), charts)) break;
    }
    setScanning(false);
  }, [charts, weeks, cap]);

  useEffect(() => {
    if (ready && charts.length > 0 && weeks.length > 0) scan();
  }, [ready, scan]);

  async function toggle(item) {
    const k = keyOf(item);
    const applied = !appliedSet.has(k);
    setAppliedSet((prev) => {
      const n = new Set(prev);
      applied ? n.add(k) : n.delete(k);
      return n;
    });
    try {
      const res = await fetch("/api/applied", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folioId,
          chart: item.chart,
          nmNumber: item.nmNumber,
          weekYear: item.weekYear,
          weekNumber: item.weekNumber,
          applied,
        }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setError(`Could not save NM ${item.nmNumber} on chart ${item.chart}. Please try again.`);
      setAppliedSet((prev) => {
        const n = new Set(prev);
        applied ? n.delete(k) : n.add(k);
        return n;
      });
    }
  }

  const groups = computeGroups(items, charts);
  const outstandingTotal = groups.reduce(
    (sum, g) => sum + g.kept.filter((i) => !appliedSet.has(keyOf(i))).length,
    0
  );
  const scannedWeeks = Math.min(cap, weeks.length);

  return (
    <>
      <NavBar activePage="corrections" />
      <main className="flex-1">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Corrections to reconcile
            </h2>
            <p className="text-2xs text-slate-400 dark:text-slate-500 mt-0.5">
              {vesselName && (
                <span className="font-medium text-slate-500 dark:text-slate-300">
                  {vesselName}
                  <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                </span>
              )}
              Back to each chart&apos;s edition · {outstandingTotal} outstanding
            </p>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 select-none min-h-[44px]">
              <input
                type="checkbox"
                checked={outstandingOnly}
                onChange={(e) => setOutstandingOnly(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-navy-700 focus:ring-navy-600/30"
              />
              Outstanding only
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 min-h-[44px]">
              Max lookback
              <select
                value={cap}
                onChange={(e) => setCap(Number(e.target.value))}
                disabled={scanning}
                className="input-field py-1.5 w-auto"
              >
                {CAP_OPTIONS.map((n) => (
                  <option key={n} value={n}>{n} weeks</option>
                ))}
              </select>
            </label>
            <button onClick={scan} disabled={scanning} className="btn-secondary text-sm min-h-[44px]">
              {scanning ? "Scanning…" : "Rescan"}
            </button>
          </div>

          {scanning && (
            <div className="card p-4">
              <div className="flex items-center justify-between text-2xs text-slate-500 dark:text-slate-400 mb-2">
                <span>Scanning back to chart editions…</span>
                <span className="tabular-nums">{progress.done}/{progress.total} weeks</span>
              </div>
              <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-navy-700 dark:bg-navy-400 rounded-full transition-all duration-300"
                  style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                />
              </div>
              <p className="text-2xs text-slate-400 dark:text-slate-500 mt-2">
                First scan is slower while weeks are parsed; results are cached afterwards.
              </p>
            </div>
          )}

          {error && (
            <div className="bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900 text-red-700 dark:text-red-300 rounded-xl px-4 py-3 text-sm" role="alert">
              {error}
            </div>
          )}

          {failedWeeks.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900 text-amber-800 dark:text-amber-200 rounded-xl px-4 py-3 text-sm" role="alert">
              Could not read {failedWeeks.map(weekLabel).join(", ")}. Corrections from{" "}
              {failedWeeks.length === 1 ? "that week" : "those weeks"} are missing below — press Rescan to try again.
            </div>
          )}

          {ready && charts.length === 0 && (
            <div className="card p-8 text-center">
              <p className="text-slate-500 dark:text-slate-400 text-sm">No charts in your active folio.</p>
              <Link href="/" className="text-navy-700 dark:text-navy-300 text-sm font-medium mt-2 inline-block">
                Add charts on the dashboard
              </Link>
            </div>
          )}

          {groups.map((g) => {
            const { chart } = g;
            const visible = outstandingOnly
              ? g.kept.filter((i) => !appliedSet.has(keyOf(i)))
              : g.kept;
            if (outstandingOnly && visible.length === 0) return null;
            const outstanding = g.kept.filter((i) => !appliedSet.has(keyOf(i))).length;

            return (
              <div key={chart} className="card overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">{chart}</span>
                    {names[chart] && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{names[chart]}</span>
                    )}
                    <span className="ml-auto text-2xs text-slate-400 dark:text-slate-500">
                      {outstanding} outstanding
                    </span>
                  </div>
                  <p className="text-2xs mt-1">
                    {g.boundaryReached ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Edition {g.editionDate !== "unknown" ? g.editionDate : "(date n/a)"} · {g.kept.length} correction{g.kept.length !== 1 ? "s" : ""} since
                      </span>
                    ) : g.hadAny ? (
                      <span className="text-amber-600 dark:text-amber-400">
                        {scanning
                          ? "Tracing back to this chart's edition…"
                          : `Edition not reached in ${scannedWeeks} weeks${g.continuesFrom ? ` — earlier corrections continue from NM ${g.continuesFrom}` : ""}. Increase lookback`}
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">
                        No corrections found in last {scannedWeeks} weeks{scanning ? " (scanning…)" : ""}
                      </span>
                    )}
                  </p>
                  {!scanning && g.gaps.length > 0 && (
                    <p className="text-2xs mt-1 font-medium text-red-600 dark:text-red-400" role="alert">
                      Missing from this list: NM {g.gaps.join(", ")}. A later correction refers back to {g.gaps.length === 1 ? "it" : "them"}.
                    </p>
                  )}
                </div>
                {visible.length > 0 && (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visible.map((item) => {
                      const k = keyOf(item);
                      const done = appliedSet.has(k);
                      return (
                        <li key={k}>
                          <label className="flex items-center gap-3 px-5 py-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 min-h-[44px]">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => toggle(item)}
                              className="w-5 h-5 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500/30 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className={`text-sm font-mono ${done ? "text-slate-400 dark:text-slate-600 line-through" : "text-slate-800 dark:text-slate-200"}`}>
                                NM {item.nmNumber}
                                {editionDateOf(item.previousUpdate) && (
                                  <span className="ml-2 text-2xs font-sans text-emerald-600 dark:text-emerald-400">edition</span>
                                )}
                              </p>
                              {item.unconfirmed && (
                                <p className="text-2xs text-amber-700 dark:text-amber-300">Check this notice in the bulletin</p>
                              )}
                              {item.subject && (
                                <p className={`text-2xs truncate ${done ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                                  {item.subject}
                                </p>
                              )}
                            </div>
                            <span className="text-2xs text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                              Wk {String(item.weekNumber).padStart(2, "0")}/{String(item.weekYear).slice(-2)}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </main>
      <Footer />
    </>
  );
}
