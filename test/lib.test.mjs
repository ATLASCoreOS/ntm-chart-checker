import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChartList, normalizeChartIds } from "../lib/chartId.js";
import { buildChain } from "../lib/correctionChain.js";
import { correctionView } from "../lib/excerpt.js";
import { layoutPage } from "../lib/pdfText.js";
import { parseBlockFilename, identifyPDFs, attachBlocks } from "../lib/scraper.js";

test("chart numbers are recognised however they are typed", () => {
  assert.deepEqual(parseChartList("BA 1534, 2182c DE50\n5614_1; aus 143, 0090"), ["1534", "2182C", "DE 50", "5614_1", "Aus 143", "90"]);
  assert.deepEqual(parseChartList("INT 1558"), []); // an INT number is a different chart
  assert.deepEqual(parseChartList("Humber"), []);
  assert.deepEqual(normalizeChartIds([1534, 90, "DE 50", "5614_10", "5614_2", 0, "x"]), ["90", "1534", "5614_2", "5614_10", "DE 50"]);
});

const c = (nmNumber, previousUpdate, weekNumber, weekYear = 2026) => ({ nmNumber, previousUpdate, weekNumber, weekYear });

test("correction chain stops at the edition and keeps same-week corrections", () => {
  const r = buildChain([c("441", "New Edition 08/01/2026", 5), c("517", "441/26", 5), c("300", "12/25", 3)]);
  assert.deepEqual(r.kept.map((k) => k.nmNumber), ["517", "441"]);
  assert.equal(r.editionDate, "08/01/2026");
  assert.deepEqual(r.gaps, []);
});

test("correction chain reports a missing correction, across a year end too", () => {
  const r = buildChain([c("60", "5900/26", 2, 2027), c("5647", "New Chart 11/11/2021", 48)]);
  assert.deepEqual(r.gaps, ["5900/26"]);
  assert.equal(buildChain([c("60", "5900/26", 2, 2027)]).continuesFrom, "5900/26");
});

const item = (str, x, y, width = str.length * 4.5, height = 9) => ({ str, width, height, transform: [1, 0, 0, 1, x, y] });

test("depths are extracted as printed", () => {
  const src = item("Source: Test", 70, 736);
  assert.match(layoutPage([src, item("depth, ", 141, 683.6, 25), item("11", 166, 683.6, 9), item("2", 175, 681.7, 4.5), item(", close", 180, 683.6)]), /depth, 11₂, close/);
  assert.match(layoutPage([src, item("depth, 27", 141, 683.6, 40), item(", close", 181, 683.6)]), /depth, 27, close/);
});

test("symbols are marked, and columns stay apart", () => {
  assert.match(layoutPage([item("Source: Test", 70, 736), item("Delete ", 70, 663.5, 30), item("·{", 143, 657.5, 18, 18)]), /Delete\s+\[symbol\]/);
  assert.equal(layoutPage([item("   67", 128, 691, 25), item("515", 180, 691, 14)]), "   67  515");
});

test("checks saved by the old version no longer show 27 metres as 2.7", () => {
  const { sections } = correctionView({ excerpt: "523*  ENGLAND - Depths.\nSource: Test\nChart  1534\n [ previous update 432/26 ] ETRS89 DATUM\nInsert depth, 27\n, close N of: 52° 1´N.\nDelete depth, 11\n2\n, close NW" });
  assert.match(sections[0].text, /depth, 27, close/);
  assert.match(sections[0].text, /depth, 11₂, close/);
  assert.equal(sections[0].previousUpdate, "432/26");
});

test("every block for a chart is kept", () => {
  assert.deepEqual(parseBlockFilename("ChartIN263NM5664.pdf"), { chart: "IN 263", nmNumber: "5664", part: 1 });
  assert.deepEqual(parseBlockFilename("Chart5622_4NM5813.pdf"), { chart: "5622_4", nmNumber: "5813", part: 1 });
  const links = ["Chart1163NM5475 2.pdf", "Chart1163NM5475.pdf", "47snii26.pdf"].map((filename) => ({ filename, url: filename }));
  const corrections = { 1163: [{ nmNumber: "5475" }] };
  attachBlocks(corrections, identifyPDFs(links, ["1163"]).chartBlocks);
  assert.deepEqual(corrections["1163"][0].blocks.map((b) => b.filename), ["Chart1163NM5475.pdf", "Chart1163NM5475 2.pdf"]);
});
