/**
 * Text normalisation shared by every parser.
 *
 * Speech recognisers return Hindi in Devanagari ("राजू हाफ डे था"), Roman Hinglish
 * ("Raju half day tha") or a mix. We never translate; we only make the two scripts
 * predictable so that lexicons and name matching can work on either.
 */

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const NUKTA = "़";
const CHANDRABINDU = "ँ";
const ANUSVARA = "ं";

/** Clause separators we keep as their own tokens: comma, full stop, danda, "?" */
export const SEPARATOR = ",";

export function isDevanagari(s: string): boolean {
  return /[ऀ-ॿ]/.test(s);
}

/**
 * - Unicode NFD, then drop nukta (ज़→ज, ड़→ड) and fold chandrabindu into anusvara (पाँच→पांच)
 * - Devanagari digits → ASCII digits
 * - lower case, ₹ and "rs." become spaces, Indian digit grouping commas removed ("1,500" → "1500")
 * - sentence punctuation (। . ? ! ;) becomes a comma so the segmenter sees one separator
 */
export function normalize(input: string): string {
  let s = input.normalize("NFD").split(NUKTA).join("").split(CHANDRABINDU).join(ANUSVARA);
  s = s.normalize("NFC");
  s = s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  s = s.toLowerCase();
  s = s.replace(/(\d),(?=\d{2,3}\b)/g, "$1"); // 1,500 / 1,20,000
  s = s.replace(/₹/g, " ");
  s = s.replace(/\brs\.?(?=\s|\d|$)/g, " ");
  s = s.replace(/(\d+)\s*k\b/g, (_, n: string) => String(Number(n) * 1000)); // 5k → 5000
  s = s.replace(/[।|.?!;]+/g, ",");
  s = s.replace(/[“”"'`()[\]{}:]/g, " ");
  s = s.replace(/-/g, " ");
  s = s.replace(/\s*,\s*/g, " , ");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/^(, )+|( ,)+$/g, "").trim();
  return s;
}

/** Split a normalised string into tokens; separators stay as "," tokens. */
export function tokenize(normalized: string): string[] {
  if (!normalized) return [];
  return normalized.split(" ").filter(Boolean);
}
