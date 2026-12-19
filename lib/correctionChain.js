// Every permanent correction prints the number of the one before it for the same
// chart: "[ previous update 432/26 ]", back to "[ previous update New Edition
// 26/02/2026 ]". Following that chain is how a chart is checked by hand, and it
// shows up any correction we have missed.

/** "New Edition 26/02/2026" -> "26/02/2026"; "New Chart" -> "unknown"; "432/26" -> null */
export function editionDateOf(previousUpdate) {
  const m = /^New\s+(?:Edi-?\s*tion|Chart)\s*(\d{2}\/\d{2}\/\d{4})?/i.exec(previousUpdate || "");
  return m ? m[1] || "unknown" : null;
}

const yearOf = (it) => it.weekYear;
const numberOf = (it) => parseInt(it.nmNumber, 10) || 0;

/**
 * Order one chart's corrections newest first, stop at its current edition, and
 * report any break in the chain.
 * items: [{ nmNumber, weekYear, weekNumber, previousUpdate }]
 * Returns { kept, editionDate, boundaryReached, gaps, continuesFrom }.
 */
export function buildChain(items) {
  const list = items
    .slice()
    .sort((a, b) => yearOf(b) - yearOf(a) || numberOf(b) - numberOf(a));

  const kept = [];
  const gaps = [];
  let expected = null; // what the newer correction says should come next

  for (const it of list) {
    if (expected) {
      const actual = `${numberOf(it)}/${String(yearOf(it)).slice(-2)}`;
      if (actual !== expected) gaps.push(expected);
    }
    kept.push(it);

    const editionDate = editionDateOf(it.previousUpdate);
    if (editionDate) {
      return { kept, editionDate, boundaryReached: true, gaps, continuesFrom: null };
    }
    const m = /^0*(\d{1,5})\/(\d{2})$/.exec((it.previousUpdate || "").trim());
    expected = m ? `${m[1]}/${m[2]}` : null;
  }
  return { kept, editionDate: null, boundaryReached: false, gaps, continuesFrom: expected };
}
