"use client";

import { useState, useCallback } from "react";
import NoticePages, { pagesOf } from "./NoticePages";
import NoticeText from "./NoticeText";

export default function TPItem({ tp, chartNumber, sectionIIUrl }) {
  const [view, setView] = useState(null); // null | "text" | "page"
  const handlePdfError = useCallback(() => setView("text"), []);
  const hasText = !!tp.intro;
  const hasPages = !!sectionIIUrl && pagesOf(tp).length > 0;
  // Checks saved before December 2026 kept the chart list in `charts`
  const chartList = tp.allCharts || (Array.isArray(tp.charts) ? tp.charts.join(", ") : tp.charts);
  const toggle = (v) => setView((cur) => (cur === v ? null : v));

  return (
    <div className="border border-amber-100 dark:border-amber-900 rounded-lg overflow-hidden">
      <div className="bg-amber-50 dark:bg-amber-950/40 px-4 py-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-amber-800 dark:text-amber-200 font-mono">
          {tp.nmNumber}
        </span>
        <span className="flex gap-1.5">
          {hasPages && (
            <button onClick={() => toggle("page")} aria-expanded={view === "page"} className="btn-secondary text-2xs py-0.5 px-2">
              NtM page
            </button>
          )}
          {hasText && (
            <button onClick={() => toggle("text")} aria-expanded={view === "text"} className="btn-secondary text-2xs py-0.5 px-2">
              Text
            </button>
          )}
        </span>
      </div>
      <div className="px-4 py-2.5 bg-white dark:bg-slate-900 space-y-1">
        {tp.subject && (
          <p className="text-2xs text-slate-600 dark:text-slate-300">
            <span className="font-medium text-slate-400 dark:text-slate-500 mr-1">Subject</span>
            {tp.subject}
          </p>
        )}
        <p className="text-2xs text-slate-600 dark:text-slate-300">
          <span className="font-medium text-slate-400 dark:text-slate-500 mr-1">Charts</span>
          <span className="font-mono">{chartList}</span>
        </p>
      </div>
      {view === "page" && (
        <NoticePages item={tp} sectionIIUrl={sectionIIUrl} chartNumber={chartNumber} onError={handlePdfError} />
      )}
      {view === "text" && <NoticeText item={tp} showSubject={false} />}
    </div>
  );
}
