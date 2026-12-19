// Chart identifiers, as the UKHO prints them.
//
// A chart is NOT always a plain number. The bulletins use:
//   1534        standard ADMIRALTY chart
//   2182C       lettered chart
//   5614_1      panel/sheet of a Small Craft folio
//   5124(1)     numbered version of a routeing chart
//   DE 50, Aus 143, JP 1172, IN 31 ...   national charts ADMIRALTY has adopted
//
// Everything in the app uses the canonical string form above. Safe to import
// from both server and client code (no data files, no Node APIs).

const PREFIX_CASE = { AUS: "Aus" };
const NOT_A_CHART_PREFIX = new Set(["INT", "NP", "NM", "WK", "ENC", "NO"]);

const ID_RE = /^(?:([A-Z]{2,3})[\s-]*)?0*(\d{1,5}) ?([A-Z])?(?:_(\d{1,3})|\((\d{1,3})\))?$/i;

// National series seen in the bulletins. Only used to split up pasted prose; a
// prefix that isn't listed still works when a chart is typed on its own.
const KNOWN_PREFIX = "AUS|BD|BE|BR|CL|CN|CP|DE|DK|ES|FI|FR|GR|ID|IN|IT|JP|KR|MY|NL|NZ|PNG|PT|SE|SG|SLB|TH|TR|US|WS|ZA";
// (No lookbehind: this runs in the browser, and older iPads reject it.)
const TOKEN_RE = new RegExp(
  `(?:^|[^\\w.\u00b7])((?:(?:${KNOWN_PREFIX})[ \\t-]*)?\\d{1,5}[A-Z]?(?:_\\d{1,3}|\\(\\d{1,3}\\))?)(?!\\w)`,
  "gi"
);

/** Canonical form of a chart identifier, or null if it isn't one. */
export function normalizeChartId(input) {
  if (input === null || input === undefined) return null;
  let text = String(input).trim().replace(/\s+/g, " ");
  text = text.replace(/^(?:chart|BA)\s*(?=\d)/i, ""); // "BA 1534" -> "1534"
  const m = ID_RE.exec(text);
  if (!m) return null;

  const [, rawPrefix, digits, letter, panel, version] = m;
  if (Number(digits) === 0) return null;

  let prefix = "";
  if (rawPrefix) {
    const upper = rawPrefix.toUpperCase();
    if (NOT_A_CHART_PREFIX.has(upper)) return null;
    prefix = (PREFIX_CASE[upper] || upper) + " ";
  }
  return (
    prefix +
    digits +
    (letter ? letter.toUpperCase() : "") +
    (panel ? `_${Number(panel)}` : "") +
    (version ? `(${Number(version)})` : "")
  );
}

/** Pull every chart identifier out of pasted text ("1534, 2182c DE50\n5614_1"). */
export function parseChartList(text) {
  const ids = [];
  // INT and NP numbers are not ADMIRALTY chart numbers (INT 1558 is chart 1534)
  const source = String(text || "").replace(/\b(?:INT|NP)\s*\d+/gi, " ");
  for (const part of source.split(/[,;\n\r\t]+/)) {
    const whole = normalizeChartId(part);
    if (whole) ids.push(whole);
    else for (const m of part.matchAll(TOKEN_RE)) ids.push(normalizeChartId(m[1]));
  }
  return [...new Set(ids.filter(Boolean))];
}

function sortKey(id) {
  const m = /^(?:([A-Za-z]+) )?(\d+)([A-Z]?)(?:_(\d+)|\((\d+)\))?$/.exec(id);
  if (!m) return ["~", 0, id, 0];
  return [m[1] || "", Number(m[2]), m[3] || "", Number(m[4] || m[5] || 0)];
}

/** Folio order: ADMIRALTY charts by number, then national charts by prefix. */
export function compareChartIds(a, b) {
  const ka = sortKey(String(a));
  const kb = sortKey(String(b));
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return 0;
}

/**
 * Does a chart named in a notice belong to this folio entry?
 * "5614" in a folio means the whole Small Craft folio, so it covers 5614_1, 5614_2 ...
 * The reverse is not true, and "2182" does not cover "2182C" (different charts).
 */
export function folioEntryCovers(entry, chartInNotice) {
  return (
    entry === chartInNotice ||
    (/^\d+$/.test(entry) && chartInNotice.startsWith(`${entry}_`))
  );
}

/** Validate, canonicalise, de-duplicate and sort a list of chart identifiers. */
export function normalizeChartIds(input) {
  if (!Array.isArray(input)) return [];
  const ids = input.map(normalizeChartId).filter(Boolean);
  return [...new Set(ids)].sort(compareChartIds);
}
