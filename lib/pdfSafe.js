// The PDF report uses the standard Helvetica font, which only covers the Windows
// Latin character set. Anything else (TÜRKIYE is fine, "İstanbul Boğazi" is not)
// would print as the wrong letter, so swap it for its closest plain form.

const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const SWAP = { ı: "i", İ: "I", ł: "l", Ł: "L", đ: "d", Đ: "D", ħ: "h", Ħ: "H", ŋ: "n", "−": "-", "′": "´", "″": '"' };
const printable = (ch) => ch === "\n" || (ch >= " " && ch <= "ÿ") || EXTRA.includes(ch);

export function pdfSafe(text) {
  let out = "";
  for (const ch of String(text ?? "").normalize("NFC")) {
    if (printable(ch)) out += ch;
    else if (SWAP[ch]) out += SWAP[ch];
    else {
      const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
      out += base && [...base].every(printable) ? base : "?";
    }
  }
  return out;
}

const SUBS = "₀₁₂₃₄₅₆₇₈₉";

/** Split text into runs so subscript digits can be set small and low: "11₂". */
export function subscriptRuns(text) {
  return String(text ?? "")
    .split(/([₀-₉]+)/)
    .filter(Boolean)
    .map((run) =>
      SUBS.includes(run[0])
        ? { sub: true, text: [...run].map((c) => SUBS.indexOf(c)).join("") }
        : { sub: false, text: pdfSafe(run) }
    );
}
