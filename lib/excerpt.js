// Turns a stored correction into display-ready text. Shared by the web view and
// the PDF report so the two can never disagree about what a notice says.

const INSTRUCTION = /^(Insert|Delete|Move|Amend|Add|Remove|Substitute|Replace)\b/i;

/** Tidy one block of notice text: instructions flush left, detail indented. */
export function formatLines(text) {
  if (!text) return "";
  const out = [];
  let inInstruction = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\t/g, " ").replace(/ {3,}/g, "  ").trim().replace(/^Note:(?=\S)/, "Note: ");
    if (!line) continue;
    if (INSTRUCTION.test(line)) {
      if (out.length) out.push("");
      out.push(line);
      inInstruction = true;
    } else {
      out.push(inInstruction ? `    ${line}` : line);
    }
  }
  return out.join("\n");
}

/**
 * Display model for a correction or T&P notice:
 * { subject, source, sections: [{ chart, panel, previousUpdate, datum, text }] }
 */
export function correctionView(item) {
  if (Array.isArray(item.sections)) {
    const sections = item.sections.map((s) => ({ ...s, text: formatLines(s.text) }));
    const intro = formatLines(item.intro);
    if (intro) sections.unshift({ chart: "", panel: "", previousUpdate: "", datum: "", text: intro });
    return { subject: item.subject || "", source: item.source || "", sections };
  }
  return legacyView(item.excerpt);
}

// ---------------------------------------------------------------------------
// Checks saved before December 2026 hold one raw excerpt. In that text a depth's
// decimetre figure sits on its own line ("11\n2" is 11 metres 2), so a two-digit
// depth on one line ("depth, 27") really is 27 metres and must be left alone.
// ---------------------------------------------------------------------------

const SUB = "₀₁₂₃₄₅₆₇₈₉";

function legacyView(raw) {
  if (!raw) return { subject: "", source: "", sections: [] };
  const text = raw
    .replace(/Wk\d{2}\/\d{2}\s*\n?\s*II\s*\n?[\d\s.]*\n?/g, "\n")
    .replace(/\n\d{1,5}[^\n]*\(continued\)[^\n]*/gi, "\n")
    .replace(/(\d)\n(\d)(?=\n|,|\(| |$)/g, (_, whole, dm) => whole + SUB[dm])
    .replace(/(\([a-z]\))\s*\n\s*/g, "$1 ")
    .replace(/\n\s*,\s*/g, ", ")
    .replace(/,[ \t]*\n\s*/g, ", ")
    .replace(/\n\s+(\d{1,3}°)/g, "  $1")
    .replace(/ ?\u0301/g, "´");

  let subject = "";
  let source = "";
  const sections = [{ chart: "", panel: "", previousUpdate: "", datum: "", lines: [] }];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const current = sections[sections.length - 1];
    if (!subject) {
      subject = line.replace(/^\d+(?:\([TP]\)\/\d{2})?\*?\s+/, "");
      continue;
    }
    if (/^Source:/i.test(line)) {
      source = line.replace(/^Source:\s*/i, "");
      continue;
    }
    const prev = /\[\s*previous update\s+([^\]]+)\]/i.exec(line)?.[1]?.trim() || "";
    const datum = /((?:ETRS89|WGS84|ED50|OSGB36)(?:\s*DATUM)?)/i.exec(line)?.[1] || "";
    const chart = /^Chart\s+((?:[A-Za-z]{2,3}\s*)?\d\S*)/.exec(line)?.[1];
    if (chart) {
      const panel = /\((?!INT\b)([^)]+)\)/.exec(line)?.[1] || "";
      sections.push({ chart, panel, previousUpdate: prev, datum, lines: [] });
    } else if (!current.lines.length && (prev || /^(ETRS89|WGS84|ED50|OSGB36)/i.test(line))) {
      current.previousUpdate ||= prev;
      current.datum ||= datum;
    } else {
      current.lines.push(line);
    }
  }
  return {
    subject,
    source,
    sections: sections
      .map(({ lines, ...s }) => ({ ...s, text: formatLines(lines.join("\n")) }))
      .filter((s) => s.text || s.chart),
  };
}

/** Block PDFs attached to a correction, including the single link on older checks. */
export function blocksOf(item) {
  if (item.blocks?.length) return item.blocks;
  return item.blockUrl ? [{ url: item.blockUrl, filename: item.blockFilename }] : [];
}

/** Was the whole of Section II read? Older checks only recorded failures. */
export function isComplete(result) {
  if (typeof result.sectionIIComplete === "boolean") return result.sectionIIComplete;
  return !(result.failures || []).some((f) => /Section II/i.test(f));
}
