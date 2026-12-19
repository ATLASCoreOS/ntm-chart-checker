"use client";

import { useState, useCallback } from "react";
import { blocksOf } from "@/lib/excerpt";
import PDFBlockViewer from "./PDFBlockViewer";
import NoticePages, { pagesOf } from "./NoticePages";
import NoticeText from "./NoticeText";

export default function CorrectionItem({ correction, chartNumber, sectionIIUrl }) {
  const hasPages = !!sectionIIUrl && pagesOf(correction).length > 0;
  const [showText, setShowText] = useState(!hasPages);
  const handlePdfError = useCallback(() => setShowText(true), []);
  const blocks = blocksOf(correction);

  return (
    <div className="border border-red-100 dark:border-red-900/60 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
      {/* NM number header */}
      <div className="bg-red-50/60 dark:bg-red-950/30 px-4 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold text-red-800 dark:text-red-200 font-mono">
            NM {correction.nmNumber}
          </span>
          {blocks.length > 0 && (
            <span className="px-1.5 py-0.5 bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-200 rounded text-2xs font-medium shrink-0">
              {blocks.length === 1 ? "Block" : `${blocks.length} blocks`}
            </span>
          )}
        </div>
        {hasPages && (
          <button
            onClick={() => setShowText(!showText)}
            className="btn-secondary text-2xs py-0.5 px-2"
          >
            {showText ? "NtM page" : "Text view"}
          </button>
        )}
      </div>

      {correction.unconfirmed && (
        <p className="px-4 py-2 text-2xs text-amber-800 bg-amber-50 dark:text-amber-200 dark:bg-amber-950/30">
          The instructions for this chart could not be read automatically. Check this notice in the bulletin.
        </p>
      )}

      {hasPages && !showText && (
        <NoticePages
          item={correction}
          sectionIIUrl={sectionIIUrl}
          chartNumber={chartNumber}
          onError={handlePdfError}
        />
      )}
      {showText && <NoticeText item={correction} />}

      {blocks.map((block) => (
        <PDFBlockViewer key={block.url} blockUrl={block.url} blockFilename={block.filename} />
      ))}
    </div>
  );
}
