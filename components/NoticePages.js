"use client";

import CorrectionPDFView from "./CorrectionPDFView";

// Every page of the bulletin this item appears on. Long notices run over, and
// showing only the first page would hide the rest of the instructions.
export default function NoticePages({ item, sectionIIUrl, chartNumber, onError }) {
  const charts = Array.isArray(item.charts) ? item.charts : [chartNumber];
  return pagesOf(item).map((page) => (
    <CorrectionPDFView
      key={page}
      sectionIIUrl={sectionIIUrl}
      pageNumber={page}
      // Crop to the chart only when a single chart is meant
      chartNumber={charts.length === 1 ? charts[0] : null}
      nmNumber={item.nmNumber}
      onError={onError}
    />
  ));
}

export function pagesOf(item) {
  if (item.pdfPages) return item.pdfPages;
  return item.pdfPage ? [item.pdfPage] : []; // checks saved before December 2026
}
