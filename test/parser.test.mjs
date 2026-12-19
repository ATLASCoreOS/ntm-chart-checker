import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSectionII, auditWarnings, matchFolio, listCorrections, findTPInForce, hasTpInForceList } from "../lib/parser.js";

// Invented notices, laid out the way lib/pdfText.js extracts the real ones.
const cover = (range) => `Notices\n${range}\nADMIRALTY\nNOTICES TO MARINERS`;
const index = (...rows) => `Admiralty Chart No.  Notices\n${rows.join("\n")}\nII\n2.1\nINDEX OF CHARTS AFFECTED\nWk01/26`;
const page = (body) => `II\n2.3\n${body}\nWk01/26`;
const notice = (head, chart, prev = "5647/25") =>
  page(`${head}\nSource: Test\nChart  ${chart} [ previous update ${prev} ] WGS84 DATUM\nInsert   depth, 11₂  51° 30´·3N., 0° 30´·5E.`);
const nms = (items) => items.map((c) => c.nmNumber);

test("reads notice numbers below 100 (the first weeks of every year)", () => {
  const parsed = parseSectionII([cover("027 -- 028/26"), notice("27    ITALY - Wreck.", "1186"), notice("28*   SPAIN - Light.", "1534")]);
  const { corrections } = matchFolio(parsed, ["1186", "1534"]);
  assert.deepEqual(nms(corrections["1186"]), ["27"]);
  assert.deepEqual(nms(corrections["1534"]), ["28"]);
  assert.deepEqual(auditWarnings({ ...parsed.audit, indexedCharts: 1 }), []);
});

test("reads every style of notice heading", () => {
  const heads = [
    "500    TÜRKIYE - West Coast - Depths.",
    "501    FØROYAR - Light.",
    "502    MYANMAR (BURMA) - Depths.",
    "503* ENGLAND - East Coast - Buoyage.",
  ];
  const parsed = parseSectionII([cover("500 -- 503/26"), ...heads.map((h, i) => notice(h, String(1000 + i)))]);
  assert.deepEqual(parsed.audit.missing, []);
  // and none of them leaks into the notice before it
  assert.deepEqual(parsed.notices.map((n) => n.charts), [["1000"], ["1001"], ["1002"], ["1003"]]);
});

test("reads miscellaneous updates, including rows split over lines", () => {
  const parsed = parseSectionII([
    cover("600 -- 600/26"),
    page("600  MISCELLANEOUS UPDATES TO CHARTS\nSource: UK Hydrographic Office.\nChart  Previous Update Details\n396  641/26  Effective from 28/05/2026\nDelete reference, 2425, in position 14° 04´·9N.\n2073\nINT 1205\n382/26  Effective from 28/05/26\nAmend chart number to read, SE536"),
  ]);
  assert.deepEqual(parsed.notices[0].charts, ["396", "2073"]);
  assert.deepEqual(parsed.notices[0].sections.map((s) => s.previousUpdate), ["641/26", "382/26"]);
});

test("keeps lettered, panel and national charts distinct", () => {
  const parsed = parseSectionII([
    cover("700 -- 701/26"),
    page("700    NORTH SEA - Platform.\nSource: Test\nChart  2182C (INT 1041) [ previous update 1/26 ] WGS84 DATUM\nInsert   A\nChart DE 50 (INT 1045) [ previous update 2/26 ] WGS84 DATUM\nInsert   B\nChart 5614_4 (Panel A, Test) [ previous update 3/26 ] WGS84 DATUM\nInsert   C"),
    page("701(T)/26    NORTH SEA - Buoy.\nSource: Test\n1. Chart 1729 will be updated later.\nCharts affected -  2182A (INT 1043) -  1409 (INT\n1504) - Aus 143 - DE 50 (INT 1045) -\n 5615_1"),
  ]);
  const { corrections, tpNotices } = matchFolio(parsed, ["50", "1504", "1729", "2182", "2182C", "5614", "DE 50", "Aus 143", "1409", "5615"]);
  const hit = (o) => Object.keys(o).filter((k) => o[k].length);
  assert.deepEqual(hit(corrections).sort(), ["2182C", "5614", "DE 50"]);
  assert.deepEqual(hit(tpNotices).sort(), ["1409", "5615", "Aus 143", "DE 50"]);
  assert.equal(corrections["2182C"][0].sections[0].text, "Insert   A"); // not the next chart's
  assert.deepEqual(listCorrections(parsed, ["5614"]).map((r) => [r.entry, r.chart, r.previousUpdate]), [["5614", "5614_4", "3/26"]]);
});

test("a notice continued on the next page is kept whole, with both pages", () => {
  const parsed = parseSectionII([
    cover("800 -- 800/26"),
    page("800    INDONESIA - Cables.\nSource: Test\nChart  2903 [ previous update 1/26 ] WGS84 DATUM\nInsert   first part"),
    page("800    INDONESIA - Cables. (continued)\n  second part"),
  ]);
  const item = matchFolio(parsed, ["2903"]).corrections["2903"][0];
  assert.match(item.sections[0].text, /first part[\s\S]*second part/);
  assert.deepEqual(item.pdfPages, [2, 3]);
});

test("an unread notice is reported, never shown as clear", () => {
  const parsed = parseSectionII([cover("900 -- 902/26"), index("  1534  901", "  1543  900, 902T"), notice("900    ITALY - Wreck.", "1543"), page("902(T)/26    SPAIN - Buoy.\nSource: Test\nChart affected -  1543")]);
  assert.deepEqual(parsed.audit.missing, [901]);
  assert.match(auditWarnings(parsed.audit).join(), /Notice 901 could not be read/);
  const { corrections } = matchFolio(parsed, ["1534", "1543"]);
  assert.equal(corrections["1534"][0].nmNumber, "901");
  assert.equal(corrections["1534"][0].unconfirmed, true);
});

test("a chart in the index but not found in the notice is still listed", () => {
  const parsed = parseSectionII([cover("900 -- 900/26"), index("  1534  900", "  1543  900"), notice("900    ITALY - Wreck.", "1543")]);
  const { corrections } = matchFolio(parsed, ["1534", "1543"]);
  assert.equal(corrections["1534"][0].unconfirmed, true);
  assert.equal(corrections["1543"][0].unconfirmed, undefined);
});

test("index lists wrap over several lines", () => {
  const parsed = parseSectionII([cover("1684 -- 1700/26"), index("   90  1684T, 1685T,", "1694T, 1700T", "BD  7510  1684T", "INT  7428  1684T,", "1685T", "  102  1686T")]);
  const rows = parsed.audit.orphans.map((o) => `${o.chart}:${o.nm}`).sort();
  assert.deepEqual(rows, ["102:1686T", "90:1684T", "90:1685T", "90:1694T", "90:1700T", "BD 7510:1684T"]);
});

test("T&P in-force list: wrapped charts and subjects, any alphabet, exact charts", () => {
  const text = [
    "Cancelled Notices", "ENGLAND, East Coast.......... 1111(T)/25, 2222(P)/25,", "3333(T)/25.", "IA", "In Force 20 November 2026",
    "2049(T)/25  1427, 2182C,", "2182D.......... NORWAY, West Coast: Submarine pipeline; Works;", "Precautionary areas.......... 6,13",
    "IA.2", "Wk48/26", "IA", "8. MEDITERRANEAN AND BLACK SEAS (continued)",
    "2187(P)/25  1004.......... TÜRKIYE, Marmara Denizi: Harbour developments.......... 27",
    "5172(T)/26  90, JP 1172.......... INDIA: Wreck.......... 43",
  ].join("\n");
  assert.equal(hasTpInForceList(text), true);
  const r = findTPInForce(text, ["90", "1004", "1172", "2182", "2182D"]);
  assert.equal(r["2182D"][0].subject, "NORWAY, West Coast: Submarine pipeline; Works; Precautionary areas");
  assert.equal(r["1004"][0].nmNumber, "2187(P)/25");
  assert.equal(r["90"].length, 1);
  assert.deepEqual([r["1172"], r["2182"]], [[], []]); // JP 1172 is not chart 1172
  assert.equal(hasTpInForceList("Cancelled Notices\nENGLAND.......... 1111(T)/25,\n2222(P)/25"), false);
});
