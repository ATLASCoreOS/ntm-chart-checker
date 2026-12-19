// Chart number -> title lookup, backed by the bundled UKHO catalog
// (lib/chart-names.json, ~3,984 entries). Server-side only — do NOT import
// from a client component, or the 161 KB JSON ends up in the browser bundle.
// Clients should use the /api/charts search endpoint instead.
import chartNames from "./chart-names.json";

// "5614" on its own means a whole Small Craft folio: 5614_1, 5614_2 ...
const folioSheets = new Map();
for (const num of Object.keys(chartNames)) {
  const base = /^(\d+)_\d+$/.exec(num)?.[1];
  if (base) folioSheets.set(base, (folioSheets.get(base) || 0) + 1);
}

export function getChartName(id) {
  const key = String(id);
  if (chartNames[key]) return chartNames[key];
  const sheets = folioSheets.get(key);
  return sheets ? `Small Craft folio (all ${sheets} sheets)` : null;
}

// Typeahead search: match by chart-number prefix or title substring.
// Number-prefix matches are ranked first so "153" surfaces 1530, 1531, …
export function searchCharts(q, limit = 10) {
  const query = String(q || "").trim().toLowerCase();
  if (!query) return [];

  const exact = [];
  const prefix = [];
  const contains = [];
  if (folioSheets.has(query)) exact.push({ number: query, name: getChartName(query) });
  for (const [num, name] of Object.entries(chartNames)) {
    const lower = num.toLowerCase();
    if (lower === query) exact.unshift({ number: num, name });
    else if (lower.startsWith(query)) prefix.push({ number: num, name });
    else if (name.toLowerCase().includes(query)) contains.push({ number: num, name });
  }
  return [...exact, ...prefix, ...contains].slice(0, limit);
}
