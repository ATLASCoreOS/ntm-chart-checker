"use client";

import { useState, useEffect, useRef } from "react";

// Module-level cache: one loaded PDF shared across all correction viewers
let cachedPdf = null;
let cachedPdfUrl = null;
let loadingPromise = null;

async function loadPdf(proxyUrl) {
  if (cachedPdf && cachedPdfUrl === proxyUrl) {
    return cachedPdf;
  }
  if (loadingPromise && cachedPdfUrl === proxyUrl) {
    return loadingPromise;
  }

  cachedPdfUrl = proxyUrl;
  loadingPromise = (async () => {
    const pdfjsLib = await import("pdfjs-dist/build/pdf.mjs");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const pdf = await pdfjsLib.getDocument(proxyUrl).promise;
    cachedPdf = pdf;
    loadingPromise = null;
    return pdf;
  })();

  return loadingPromise;
}

// Find crop boundaries for a specific chart section within an NM notice.
// PDF coordinate system: Y=0 is at bottom of page, Y increases upward.
// An NM notice (e.g. 764) may cover multiple charts — we crop to just the
// "Chart {chartNumber}" section and its instructions.
function findCropBounds(textItems, nmNumber, chartNumber, pageHeight) {
  const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nm = escapeRe(String(nmNumber));

  // Group items into lines, top of page (highest Y) first; within 3 units = same line
  const lines = [];
  for (const item of [...textItems].sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = item.transform[5];
    const last = lines[lines.length - 1];
    if (!last || Math.abs(last.y - y) > 3) lines.push({ y, text: item.str });
    else last.text += " " + item.str;
  }
  for (const line of lines) line.text = line.text.replace(/\s+/g, " ").trim();

  const isFooter = (t) => /^Wk ?\d{2}\/\d{2}/.test(t);
  // "764* ENGLAND - ...", "121(T)/26 MYANMAR ..." — a number, then a name in capitals
  const isNoticeHeader = (t) => /^\d{1,5}(?:\([TP]\)\/\d{2})?\*? \p{Lu}{3}/u.test(t);
  const isThisNotice = (t) => new RegExp(`^${nm}\\*?(?: |$)`).test(t);
  const isChartLine = (t) => /^Chart /.test(t) && /\d/.test(t);

  let top = -1;
  let lastOwn = -1;
  if (chartNumber) {
    const id = escapeRe(String(chartNumber)).replace(/ /g, " ?");
    const own = new RegExp(`^Chart ${id}(?![\\w])`, "i");
    lines.forEach((l, i) => {
      if (!own.test(l.text)) return;
      if (top === -1) top = i;
      lastOwn = i;
    });
  }
  // No heading for this chart on the page (single-chart T&P, a table of
  // miscellaneous updates, or a continuation page): show the whole notice
  const chartCrop = top !== -1;
  if (!chartCrop) {
    top = lines.findIndex((l) => isThisNotice(l.text));
    if (top === -1) return null;
    lastOwn = top;
  }

  const end = lines.findIndex(
    (l, i) =>
      i > lastOwn &&
      (isFooter(l.text) ||
        (chartCrop && isChartLine(l.text)) ||
        (isNoticeHeader(l.text) && !isThisNotice(l.text)))
  );
  return {
    cropTopPdf: Math.min(lines[top].y + 14, pageHeight),
    cropBottomPdf: end === -1 ? 0 : lines[end].y + 12,
  };
}

export default function CorrectionPDFView({
  sectionIIUrl,
  pageNumber,
  chartNumber,
  nmNumber,
  onError,
}) {
  const canvasRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!sectionIIUrl || !pageNumber) {
      setLoading(false);
      setError("No PDF page available");
      return;
    }

    let cancelled = false;

    async function render() {
      try {
        const proxyUrl = `/api/pdf-proxy?url=${encodeURIComponent(sectionIIUrl)}`;
        const pdf = await loadPdf(proxyUrl);

        if (cancelled) return;

        if (pageNumber < 1 || pageNumber > pdf.numPages) {
          setError("Page out of range");
          setLoading(false);
          return;
        }

        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const scale = 2;
        const viewport = page.getViewport({ scale });
        const pageHeight = page.getViewport({ scale: 1 }).height;

        // Get text content for crop boundary detection
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const bounds = nmNumber
          ? findCropBounds(textContent.items, nmNumber, chartNumber, pageHeight)
          : null;

        // Render full page to offscreen canvas
        const offscreen = document.createElement("canvas");
        offscreen.width = viewport.width;
        offscreen.height = viewport.height;

        await page.render({
          canvasContext: offscreen.getContext("2d"),
          viewport,
        }).promise;

        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        if (bounds) {
          // Convert PDF coords to canvas coords (scaled)
          // PDF: Y=0 bottom, Y=pageHeight top
          // Canvas: Y=0 top, Y=viewport.height bottom
          const canvasTop = Math.round((pageHeight - bounds.cropTopPdf) * scale);
          const canvasBottom = Math.round((pageHeight - bounds.cropBottomPdf) * scale);
          const cropHeight = canvasBottom - canvasTop;

          if (cropHeight > 20) {
            canvas.width = viewport.width;
            canvas.height = cropHeight;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(
              offscreen,
              0, canvasTop, viewport.width, cropHeight, // source
              0, 0, viewport.width, cropHeight            // destination
            );
          } else {
            // Crop region too small, show full page
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            canvas.getContext("2d").drawImage(offscreen, 0, 0);
          }
        } else {
          // No crop — show full page
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.getContext("2d").drawImage(offscreen, 0, 0);
        }

        if (!cancelled) {
          setLoading(false);
        }
      } catch (err) {
        console.error("CorrectionPDFView error:", err.message, { sectionIIUrl, pageNumber, chartNumber });
        if (!cancelled) {
          setError(err.message);
          setLoading(false);
        }
      }
    }

    render();

    return () => {
      cancelled = true;
    };
  }, [sectionIIUrl, pageNumber, chartNumber, nmNumber]);

  useEffect(() => {
    if (error && onError) onError();
  }, [error, onError]);

  if (error) {
    return null;
  }

  return (
    <div className="border-t border-red-100">
      {loading && (
        <div className="flex items-center gap-2 text-xs text-gray-500 py-6 px-4 justify-center">
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
              fill="none"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          Loading NtM page...
        </div>
      )}
      <canvas
        ref={canvasRef}
        className="w-full bg-white"
        style={{ display: loading ? "none" : "block" }}
      />
    </div>
  );
}
