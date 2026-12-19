import { USER_AGENT } from "./constants";
import { fetchWithRetry } from "./scraper";

// Bump this whenever the extracted text changes shape. WeekCache rows written by
// an older version are ignored and re-read from the UKHO.
export const TEXT_VERSION = 2;

const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";
const SYMBOL = "[symbol]";

// Measured across 42 weekly bulletins: body text is 9 units high, chart symbols
// are drawn from a symbol font at 18, and a drying/sounding subscript sits 1.9
// units below its whole number with no gap between them.
const SYMBOL_MIN_HEIGHT = 16;
const ROW_HEIGHT = 9.5;

const clean = (s) =>
  s
    .replace(/ ?\u0301(?=[·'\d\s]|$)/g, "´") // minutes mark arrives as space + combining acute
    .replace(/\u0000/g, "");

/**
 * Rebuild readable lines from positioned PDF text.
 *
 * Reading the text items in order and breaking on every change of height (the
 * old approach) lost two things that matter on a chart correction: the gap
 * between columns ("67   515" became "67515") and the difference between a
 * depth of 11 metres and one of 1 metre 1 decimetre.
 */
export function layoutPage(items) {
  const lines = [];
  let line = "";
  let top = 0; // height of the line's first item
  let prev = null;

  // Only notice pages use the symbol font; the cover uses large type for headings
  const isNoticePage = items.some((i) => /^\s*Source:|\(continued\)/.test(i.str));

  for (const item of items) {
    const x = item.transform[4];
    const y = item.transform[5];
    const height = item.height || 0;
    let str = clean(item.str);
    if (!str) continue;

    const isSymbol = isNoticePage && height >= SYMBOL_MIN_HEIGHT && str.trim() !== "";
    if (isSymbol) str = SYMBOL;

    if (prev) {
      const prevEnd = prev.x + prev.width;
      const gap = x - prevEnd;
      const drop = prev.y - y;

      const isSubscript =
        !isSymbol &&
        !prev.isSymbol &&
        drop > 1 &&
        drop < 3 &&
        Math.abs(gap) < 1 &&
        /^\d{1,2}$/.test(str.trim()) &&
        /\d$/.test(line);
      if (isSubscript) {
        line += [...str.trim()].map((d) => SUBSCRIPTS[d]).join("");
        prev = { x, y: prev.y, width: item.width, isSymbol: false };
        continue;
      }

      const sameRow = gap > -3 && top - y <= ROW_HEIGHT && y - top <= ROW_HEIGHT;
      if (!sameRow) {
        lines.push(line);
        line = "";
        top = y;
      } else if (gap > 6) {
        line += "  ";
      } else if (gap > 1.5 || isSymbol || prev.isSymbol) {
        line += " ";
      }
    } else {
      top = y;
    }

    line += str;
    prev = { x, y, width: item.width, isSymbol };
  }
  if (line) lines.push(line);
  return lines.map((l) => l.trimEnd()).join("\n");
}

/** Extract text from a PDF buffer. Returns { text, pageTexts }. */
export async function parsePdf(buffer) {
  const pdfParse = (await import("pdf-parse")).default;
  const pageTexts = [];
  await pdfParse(buffer, {
    pagerender: async (page) => {
      const content = await page.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      const text = layoutPage(content.items);
      pageTexts.push(text);
      return text;
    },
  });
  if (!pageTexts.some((t) => t.trim())) {
    throw new Error("PDF contained no readable text");
  }
  return { text: pageTexts.join("\n\n"), pageTexts };
}

export async function downloadAndParsePDF(url) {
  const res = await fetchWithRetry(url, { headers: { "User-Agent": USER_AGENT } });
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new Error("UKHO returned something that is not a PDF");
  }
  return parsePdf(buffer);
}
