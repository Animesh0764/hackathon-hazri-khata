import { normalize } from "./normalize";
import { transliterate } from "./transliterate";

/**
 * Phonetic key for Indian names, script-agnostic.
 *
 *   "Raju" | "Rajoo" | "राजू" | "राजु"  → "raju"
 *   "Sunita" | "सुनीता"                 → "sunita"
 *   "Pappu" | "पप्पू"                   → "papu"
 *
 * Two words with the same key sound the same to a listener; that is all we need
 * for matching a spoken name against the worker list.
 */
export function phoneticKey(word: string): string {
  let s = normalize(word);
  s = transliterate(s);
  s = s.replace(/[^a-z]/g, "");
  // Aspirates and close sounds speakers and recognisers swap freely.
  s = s
    .replace(/chh/g, "c")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/ph/g, "f")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/jh/g, "j")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/bh/g, "b")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/ck/g, "k")
    .replace(/x/g, "ks");
  // Long vowels → short vowels.
  s = s.replace(/aa/g, "a").replace(/ee|ii/g, "i").replace(/oo|uu/g, "u").replace(/ai/g, "e");
  // Final "y" sounds like "i" (Sonny/Sonu style endings, "Bunty").
  s = s.replace(/y$/g, "i");
  // Silent trailing "h" ("Rajesh" keeps s, but "Shah" → "sa", "Tunnah" rare) — drop "h" after a vowel at end.
  s = s.replace(/([aeiou])h$/g, "$1");
  // Collapse doubled letters ("Pappu" → "papu", "Sattu" → "satu").
  s = s.replace(/(.)\1+/g, "$1");
  return s;
}

/** Key for a multi-word name or nickname ("bada raju" → "bada raju"). */
export function phraseKey(phrase: string): string {
  return normalize(phrase)
    .split(/\s+/)
    .filter((w) => w && w !== ",")
    .map(phoneticKey)
    .filter(Boolean)
    .join(" ");
}

/** Classic Levenshtein distance, used for near-miss name matches. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = curr;
  }
  return prev[b.length] ?? 0;
}
