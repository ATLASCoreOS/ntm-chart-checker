import { normalizeChartId, compareChartIds } from "./chartId";

// ---------------------------------------------------------------------------
// Section II: chart corrections and T&P notices
//
// The bulletin says the same thing twice: once in the INDEX OF CHARTS AFFECTED
// and once in the notices themselves. It also prints its notice range on the
// cover ("437 -- 531/26"). We read all three and compare them, so a notice the
// parser fails to understand is reported instead of showing a chart as clear.
// ---------------------------------------------------------------------------

const ID = String.raw`(?:[A-Za-z]{2,3}[ \t]*)?\d{1,5}[A-Z]?(?:_\d{1,3}|\(\d{1,3}\))?`;

// "437 -- 531/26"
const RANGE_RE = /^\s*0*(\d{1,5})\s*-{1,2}\s*0*(\d{1,5})\/(\d{2})\s*$/m;

// "523*  ENGLAND - ...", "121(T)/26  MYANMAR (BURMA) - ...", "90  INDIA - ..."
// No minimum digits (week 1 starts in the 20s), any alphabet (TÜRKIYE, FØROYAR)
// and any spacing (a long number plus "*" can leave a single space).
const HEADER_RE = /^(\d{1,5})(?:\(([TP])\)\/(\d{2}))?(\*)?\s+(\p{Lu}[\p{Lu}'’.-]{2,}(?![\p{Ll}\d]).*)$/u;

const CHART_LINE_RE = new RegExp(`^\\s*Chart\\s+(${ID})(?=[\\s(\\[]|$)(.*)$`);
const AFFECTED_RE = /^\s*Charts?\s+affected\s*[-–]+\s*/i;
const FURNITURE_RE = /^\s*(?:Wk\s?\d{2}\/\d{2}|I{1,3}A?|\d|\d?\.\d{1,3})\s*$/;

const nmKey = (n) => (n.type ? `${n.number}(${n.type})/${n.year}` : String(n.number));

/** Notice range printed on the cover, e.g. { first: 437, last: 531, year: "26" }. */
export function parseCoverRange(pageTexts) {
  for (const page of pageTexts.slice(0, 2)) {
    const m = RANGE_RE.exec(page);
    if (m && Number(m[2]) >= Number(m[1])) {
      return { first: Number(m[1]), last: Number(m[2]), year: m[3] };
    }
  }
  return null;
}

function parseHeader(line, following, range) {
  const m = HEADER_RE.exec(line);
  if (!m) return null;
  const number = Number(m[1]);
  if (range && (number < range.first || number > range.last)) return null;

  const title = m[5].trim();
  // A catalogue table row can look like a header ("1253 INT 1412"), so ask for
  // one of the things only a real notice has.
  const next = following.slice(0, 4).join("\n");
  const looksReal =
    /\(continued\)/.test(title + "\n" + next) || /^\s*Source:/m.test(next);
  if (!looksReal) return null;

  return {
    number,
    type: m[2] || "",
    year: m[3] || range?.year || "",
    starred: !!m[4],
    title: title.replace(/\s*\(continued\)\s*$/, ""),
  };
}

// One index row: "1543  441, 517", "2182C  501", "DE  50  454T, 480"
const INDEX_ROW_RE = new RegExp(
  `^\\s*(${ID.replace("[ \\t]*", "\\s*")})\\s{2,}(\\d{1,5}[TP]?(?:\\s*,\\s*\\d{1,5}[TP]?)*)\\s*(,?)\\s*$`
);
const INDEX_WRAP_RE = /^\s*,?\s*(\d{1,5}[TP]?(?:\s*,\s*\d{1,5}[TP]?)*)\s*(,?)\s*$/;

/** INDEX OF CHARTS AFFECTED -> Map(chart id -> ["441", "454T"]). INT numbers are skipped. */
export function parseIndex(pageTexts) {
  const index = new Map();
  for (const page of pageTexts) {
    if (!page.includes("INDEX OF CHARTS AFFECTED")) continue;
    let current = null;
    let open = false;
    for (const line of page.split("\n")) {
      const row = INDEX_ROW_RE.exec(line);
      if (row) {
        current = normalizeChartId(row[1]); // null for INT numbers: same charts, listed twice
        open = row[3] === ",";
        if (current) {
          const list = index.get(current) || [];
          index.set(current, list.concat(row[2].match(/\d+[TP]?/g)));
        }
        continue;
      }
      const wrap = INDEX_WRAP_RE.exec(line);
      if (wrap && (open || /^\s*,/.test(line))) {
        open = wrap[2] === ",";
        if (current) index.get(current).push(...wrap[1].match(/\d+[TP]?/g));
        continue;
      }
      open = false;
    }
  }
  return index;
}

function readBracket(text) {
  const m = /\[\s*previous\s+update\s+([^\]]*)\]/i.exec(text.replace(/-\n/g, "").replace(/\s+/g, " "));
  return m ? m[1].trim() : "";
}

function finishSection(section) {
  const joined = section.head.join(" ");
  section.previousUpdate = readBracket(section.head.join("\n"));
  const datum = /\]\s*([A-Z][A-Z0-9 /]*DATUM|UNDETERMINED DATUM)/.exec(joined);
  section.datum = datum ? datum[1].replace(/\s+/g, " ").trim() : "";
  const panel = joined
    .replace(/\[[^\]]*\].*$/, "")
    .match(/\((?!INT\b)([^()]*(?:\([^()]*\)[^()]*)*)\)/);
  section.panel = panel ? panel[1].trim() : "";
  section.text = section.body.join("\n").trim();
  delete section.head;
  delete section.body;
  return section;
}

/** Split a permanent notice into its "Chart NNNN [previous update ...]" sections. */
function parseChartSections(lines) {
  const sections = [];
  const preamble = [];
  let current = null;

  for (let i = 0; i < lines.length; i++) {
    const { text, page } = lines[i];
    const m = CHART_LINE_RE.exec(text);
    // The heading always carries "[ previous update ... ]", sometimes wrapped
    // over the next line or two. A chart merely mentioned in prose does not.
    let headLength = 0;
    if (m) {
      for (let n = 1; n <= 4 && i + n <= lines.length; n++) {
        const block = lines.slice(i, i + n).map((l) => l.text).join("\n");
        if (n > 1 && CHART_LINE_RE.test(lines[i + n - 1].text)) break;
        if (/\[\s*previous\s+update[\s\S]*\]/i.test(block)) {
          headLength = n;
          break;
        }
      }
    }
    if (headLength) {
      if (current) sections.push(finishSection(current));
      current = {
        chart: normalizeChartId(m[1]),
        head: lines.slice(i, i + headLength).map((l) => l.text),
        body: [],
        pages: [page],
      };
      // The datum can fall on the line after the bracket
      if (!/DATUM/.test(current.head.join(" ")) && /^\s*[A-Z0-9 /]*DATUM\s*$/.test(lines[i + headLength]?.text || "")) {
        current.head.push(lines[i + headLength].text);
        headLength++;
      }
      i += headLength - 1;
    } else if (current) {
      current.body.push(text);
      if (text.trim() && !current.pages.includes(page)) current.pages.push(page);
    } else {
      preamble.push(text);
    }
  }
  if (current) sections.push(finishSection(current));
  return { sections, preamble };
}

/** "MISCELLANEOUS UPDATES TO CHARTS" is a table, one row per chart. */
const MISC_ROW_RE = new RegExp(`^\\s*(${ID})(?:\\s{2,}(\\d{1,4}/\\d{2}|New (?:Edition|Chart)[\\d/ ]*)\\b(.*))?$`);

function parseMiscRows(lines, indexed) {
  const sections = [];
  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const { text, page } = lines[i];
    const m = MISC_ROW_RE.exec(text);
    const chart = m && !/^\s*INT\b/.test(text) ? normalizeChartId(m[1]) : null;
    let previousUpdate = m?.[2]?.trim() || "";
    let first = m?.[3]?.trim() || "";
    let skip = 0;

    if (chart && !previousUpdate) {
      // "689 / INT 1240 / 382/26  Effective from ..." spread over several lines
      for (let n = 1; n <= 2 && !previousUpdate; n++) {
        const row = /^\s*(\d{1,4}\/\d{2}|New (?:Edition|Chart)[\d/ ]*)\b(.*)$/.exec(lines[i + n]?.text || "");
        if (row) {
          previousUpdate = row[1].trim();
          first = row[2].trim();
          skip = n;
        } else if (!/^\s*INT\s+\d+\s*$/.test(lines[i + n]?.text || "")) break;
      }
    }
    if (chart && previousUpdate && (!indexed.size || indexed.has(chart))) {
      current = { chart, panel: "", previousUpdate, datum: "", body: first ? [first] : [], pages: [page] };
      sections.push(current);
      i += skip;
    } else if (current) {
      if (/^\s*INT\s+\d+\s*$/.test(text)) continue;
      current.body.push(text);
      if (text.trim() && !current.pages.includes(page)) current.pages.push(page);
    }
  }
  return sections.map(({ body, ...s }) => ({ ...s, text: body.join("\n").trim() }));
}

/** "Charts affected - 2182A (INT 1043) - DE 50 - 5615_1" -> ids, as printed. */
function parseAffected(lines) {
  let start = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (AFFECTED_RE.test(lines[i].text)) {
      start = i;
      break;
    }
  }
  if (start === -1) return { charts: [], end: lines.length };
  const text = lines
    .slice(start)
    .map((l) => l.text)
    .join(" ")
    .replace(AFFECTED_RE, "")
    .replace(/\(\s*INT\s*\d+[A-Z]?\s*\)/g, " ");
  const charts = text
    .split(/\s[-–]\s|\s[-–]$|^[-–]\s/)
    .map(normalizeChartId)
    .filter(Boolean);
  return { charts: [...new Set(charts)], end: start };
}

/**
 * Parse Section II from per-page text (see lib/pdfText.js).
 * Returns { range, notices, audit } where each notice is
 * { nmNumber, number, type, year, starred, title, source, intro, charts, sections, pages }.
 */
export function parseSectionII(pageTexts) {
  const range = parseCoverRange(pageTexts);
  const index = parseIndex(pageTexts);

  // index, inverted: "454T" -> Set(charts)
  const indexedCharts = new Map();
  for (const [chart, nms] of index) {
    for (const nm of nms) {
      if (!indexedCharts.has(nm)) indexedCharts.set(nm, new Set());
      indexedCharts.get(nm).add(chart);
    }
  }

  // 1. Cut the pages into notices. "(continued)" pages join the notice they continue.
  const byKey = new Map();
  let current = null;
  pageTexts.forEach((page, p) => {
    if (page.includes("INDEX OF CHARTS AFFECTED")) {
      current = null;
      return;
    }
    const lines = page.split("\n").filter((l) => !FURNITURE_RE.test(l));
    let sawHeader = false;
    lines.forEach((line, i) => {
      const header = parseHeader(line, lines.slice(i + 1), range);
      if (header) {
        sawHeader = true;
        const key = nmKey(header);
        current = byKey.get(key);
        if (!current) {
          current = { ...header, nmNumber: key, lines: [], pages: [] };
          byKey.set(key, current);
        }
        if (!current.pages.includes(p + 1)) current.pages.push(p + 1);
        return;
      }
      if (!current || (i === 0 && !sawHeader && !/^II\b/m.test(page))) return;
      if (/^\s*\(continued\)\s*$/.test(line)) return;
      if (!current.pages.includes(p + 1)) current.pages.push(p + 1);
      current.lines.push({ text: line, page: p + 1 });
    });
  });

  // 2. Read each notice.
  const notices = [];
  for (const { lines, ...notice } of byKey.values()) {
    const indexed = indexedCharts.get(`${notice.number}${notice.type}`) || new Set();

    // Title can wrap; it ends where "Source:" begins
    const src = lines.findIndex((l) => /^\s*Source:/.test(l.text));
    if (src > 0 && src <= 3) {
      notice.title = [notice.title, ...lines.slice(0, src).map((l) => l.text.trim())].join(" ");
    }
    notice.source = src >= 0 ? lines[src].text.replace(/^\s*Source:\s*/, "").trim() : "";
    const body = src >= 0 ? lines.slice(src + 1) : lines;

    if (notice.type) {
      const { charts, end } = parseAffected(body);
      notice.charts = charts;
      notice.sections = [];
      notice.intro = body.slice(0, end).map((l) => l.text).join("\n").trim();
    } else if (/^MISCELLANEOUS UPDATES/.test(notice.title)) {
      notice.sections = parseMiscRows(body, indexed);
      notice.charts = [...new Set(notice.sections.map((s) => s.chart))];
      notice.intro = "";
    } else {
      const { sections, preamble } = parseChartSections(body);
      notice.sections = sections;
      notice.charts = [...new Set(sections.map((s) => s.chart).filter(Boolean))];
      notice.intro = preamble.join("\n").trim();
    }

    // Trust the index too: a chart it lists for this notice is affected even if
    // we could not find that chart's own instructions.
    notice.unconfirmed = [...indexed].filter((c) => !notice.charts.includes(c));
    notice.charts.push(...notice.unconfirmed);
    notices.push(notice);
  }

  // 3. Audit against the cover and the index.
  const found = new Set(notices.map((n) => n.number));
  const missing = [];
  if (range) {
    for (let n = range.first; n <= range.last; n++) if (!found.has(n)) missing.push(n);
  }
  // Index entries whose notice we never found at all
  const orphans = [];
  for (const [nm, charts] of indexedCharts) {
    if (!found.has(parseInt(nm, 10))) {
      for (const chart of charts) orphans.push({ nm, chart });
    }
  }
  const audit = {
    range,
    expected: range ? range.last - range.first + 1 : null,
    found: found.size,
    missing,
    orphans,
    indexedCharts: index.size,
    unconfirmed: notices.flatMap((n) => n.unconfirmed.map((chart) => ({ nm: n.nmNumber, chart }))),
    unreadable: notices.filter((n) => n.charts.length === 0).map((n) => n.nmNumber),
  };
  return { range, notices, audit };
}

/** Plain-language problems with a parsed week. Empty means every notice was accounted for. */
export function auditWarnings(audit) {
  const out = [];
  const list = (xs) => xs.slice(0, 12).join(", ") + (xs.length > 12 ? ` and ${xs.length - 12} more` : "");
  if (!audit.range) {
    out.push("The notice range on the bulletin's cover could not be read, so completeness could not be confirmed");
  }
  if (audit.missing.length) {
    out.push(`Notice${audit.missing.length > 1 ? "s" : ""} ${list(audit.missing)} could not be read — check the bulletin by hand`);
  }
  if (!audit.indexedCharts) {
    out.push("The index of charts affected could not be read, so results were not cross-checked");
  }
  if (audit.unreadable.length) {
    out.push(`No charts could be read for notice${audit.unreadable.length > 1 ? "s" : ""} ${list(audit.unreadable)} — check the bulletin by hand`);
  }
  return out;
}

function toItem(notice, charts) {
  const sections = notice.sections.filter((s) => charts.includes(s.chart));
  const unconfirmed = notice.type ? false : sections.length === 0;
  const pages = sections.length
    ? [...new Set(sections.flatMap((s) => s.pages))].sort((a, b) => a - b)
    : notice.pages;
  return {
    nmNumber: notice.nmNumber,
    subject: notice.title,
    source: notice.source,
    intro: notice.intro,
    sections: sections.map(({ pages: _pages, ...s }) => s),
    previousUpdate: sections[0]?.previousUpdate || "",
    hasBlockFlag: notice.starred,
    pdfPages: pages,
    charts: charts.slice().sort(compareChartIds), // which of the folio's charts this is about
    ...(unconfirmed ? { unconfirmed: true } : {}),
    ...(notice.type ? { allCharts: notice.charts.slice().sort(compareChartIds).join(", ") } : {}),
  };
}

/**
 * Match a parsed week to a folio.
 * Returns { corrections, tpNotices }, each { [folio entry]: item[] }.
 * Permanent corrections and T&P notices are kept apart: the first are inked on
 * the chart, the second pencilled.
 */
export function matchFolio({ notices, audit }, entries) {
  const corrections = {};
  const tpNotices = {};
  for (const e of entries) {
    corrections[e] = [];
    tpNotices[e] = [];
  }
  const wanted = new Set(entries);
  const entriesFor = (chart) => {
    const base = /^(\d+)_\d+$/.exec(chart)?.[1];
    return [chart, base].filter((e) => e && wanted.has(e));
  };

  for (const notice of notices) {
    const hits = new Map(); // folio entry -> charts in this notice it covers
    for (const chart of notice.charts) {
      for (const e of entriesFor(chart)) hits.set(e, [...(hits.get(e) || []), chart]);
    }
    for (const [e, charts] of hits) {
      (notice.type ? tpNotices : corrections)[e].push(toItem(notice, charts));
    }
  }

  // The index lists it but the notice itself was never found: still report it.
  for (const { nm, chart } of audit?.orphans || []) {
    for (const e of entriesFor(chart)) {
      const type = /[TP]$/.exec(nm)?.[0];
      const number = type ? `${parseInt(nm, 10)}(${type})/${audit.range?.year || ""}` : nm;
      (type ? tpNotices : corrections)[e].push({
        nmNumber: number,
        subject: "Listed in the index of charts affected, but the notice could not be read",
        source: "",
        intro: "",
        sections: [],
        previousUpdate: "",
        pdfPages: [],
        charts: [chart],
        unconfirmed: true,
      });
    }
  }

  const byNumber = (a, b) => parseInt(a.nmNumber, 10) - parseInt(b.nmNumber, 10);
  for (const e of entries) {
    corrections[e].sort(byNumber);
    tpNotices[e].sort(byNumber);
  }
  return { corrections, tpNotices };
}

/**
 * Permanent corrections for the corrections log, one row per actual chart (a
 * Small Craft folio entry such as "5614" yields 5614_1, 5614_4 ... separately,
 * because each sheet has its own correction history).
 */
export function listCorrections(parsed, entries) {
  const { corrections } = matchFolio(parsed, entries);
  const rows = [];
  const seen = new Set();
  for (const entry of entries) {
    for (const c of corrections[entry]) {
      for (const chart of c.charts) {
        const key = `${chart}|${c.nmNumber}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({
          entry,
          chart,
          nmNumber: c.nmNumber,
          subject: c.subject,
          previousUpdate: c.sections.find((s) => s.chart === chart)?.previousUpdate || "",
          ...(c.unconfirmed ? { unconfirmed: true } : {}),
        });
      }
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Section IA: T&P notices in force (monthly, in the full wknm bulletin)
// ---------------------------------------------------------------------------

const ENTRY_START = /^\s*(\d{1,5}\([TP]\)\/\d{2})\s+(?=\S)/;
const IA_FURNITURE = /^\s*(?:Wk\s?\d{2}\/\d{2}|IA|IA?\.\d+|1A\.\d+|\d{1,2}\.\s+\p{Lu}[\p{Lu}\s,.()&'’-]*(?:\(continued\))?)\s*$/u;

/** Text before Section II of the full bulletin. */
export function extractSectionIA(pageTexts) {
  const firstNotice = pageTexts.findIndex(
    (p) =>
      p.includes("INDEX OF CHARTS AFFECTED") ||
      p.split("\n").some((l, i, all) => parseHeader(l, all.slice(i + 1), null))
  );
  return (firstNotice === -1 ? pageTexts : pageTexts.slice(0, firstNotice)).join("\n\n");
}

/**
 * Parse every entry of the in-force list:
 *   "2049(T)/25  1427, 2182C,\n2182D........ NORWAY, West Coast: Works.......... 6,13"
 * The chart list and the subject can each wrap over several lines.
 */
export function parseInForce(sectionIAText) {
  const entries = [];
  let current = null;
  for (const line of String(sectionIAText || "").split("\n")) {
    if (IA_FURNITURE.test(line)) continue;
    if (/^\s*Cancelled Notices/i.test(line)) {
      current = null;
      continue;
    }
    const m = ENTRY_START.exec(line);
    if (m) {
      current = { nmNumber: m[1], raw: line.slice(m[0].length) };
      entries.push(current);
    } else if (current) {
      current.raw += "\n" + line;
    }
  }

  const out = [];
  for (const { nmNumber, raw } of entries) {
    const m = /^([\s\S]*?)(?:\.\s*){3,}([\s\S]*)$/.exec(raw);
    if (!m) continue;
    const tokens = m[1].replace(/\s+/g, " ").split(",").map((t) => t.trim()).filter(Boolean);
    const charts = tokens.map(normalizeChartId);
    // The list of *cancelled* notices has the same number format but no chart list
    if (!charts.length || charts.some((c) => c === null)) continue;
    const subject = m[2].split(/(?:\.\s*){3,}/)[0].replace(/\s+/g, " ").trim();
    out.push({ nmNumber, charts: [...new Set(charts)], subject });
  }
  return out;
}

export function hasTpInForceList(sectionIAText) {
  return parseInForce(sectionIAText).length > 0;
}

export function findTPInForce(sectionIAText, entries) {
  const result = {};
  for (const e of entries) result[e] = [];
  const seen = new Set();
  for (const { nmNumber, charts, subject } of parseInForce(sectionIAText)) {
    for (const chart of charts) {
      const base = /^(\d+)_\d+$/.exec(chart)?.[1];
      for (const e of [chart, base]) {
        if (!e || !result[e] || seen.has(`${e}|${nmNumber}`)) continue;
        seen.add(`${e}|${nmNumber}`);
        result[e].push({ nmNumber, charts: charts.join(", "), subject });
      }
    }
  }
  return result;
}
