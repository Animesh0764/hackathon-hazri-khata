/**
 * Finds rupee amounts in a token stream, in digits or spoken Hindi/Hinglish.
 *
 *   "500"                 → 500
 *   "dedh hazaar"         → 1500      "डेढ हजार"   → 1500
 *   "saadhe paanch sau"   → 550       "ढाई सौ"     → 250
 *   "paune do sau"        → 175       "sawa sau"   → 125
 *   "do hazaar paanch sau"→ 2500      "12 hazaar"  → 12000
 *   "1 lakh 20 hazaar"    → 120000
 *
 * Tokens must already be normalised (see text/normalize).
 */

export interface NumberSpan {
  value: number;
  /** token index range [start, end) */
  start: number;
  end: number;
  /** 1 for digits, lower for spoken words */
  confidence: number;
}

const BASE: Record<string, number> = {
  // Roman
  ek: 1,
  teen: 3,
  tin: 3,
  char: 4,
  chaar: 4,
  panch: 5,
  paanch: 5,
  pach: 5,
  chhe: 6,
  chhah: 6,
  chah: 6,
  che: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  das: 10,
  dus: 10,
  gyarah: 11,
  gyara: 11,
  barah: 12,
  bara: 12,
  baarah: 12,
  terah: 13,
  tera: 13,
  chaudah: 14,
  chauda: 14,
  pandrah: 15,
  pandra: 15,
  solah: 16,
  sola: 16,
  satrah: 17,
  satra: 17,
  atharah: 18,
  athara: 18,
  unnis: 19,
  unees: 19,
  bees: 20,
  bis: 20,
  pachchis: 25,
  pachis: 25,
  pachees: 25,
  tees: 30,
  tis: 30,
  chalis: 40,
  chaalis: 40,
  pachas: 50,
  pachaas: 50,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twenty: 20,
  fifty: 50,
  // Devanagari (after normalisation: no nukta, chandrabindu → anusvara)
  एक: 1,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाच: 5,
  छह: 6,
  छः: 6,
  छे: 6,
  सात: 7,
  आठ: 8,
  दस: 10,
  ग्यारह: 11,
  बारह: 12,
  तेरह: 13,
  चौदह: 14,
  पंद्रह: 15,
  पन्द्रह: 15,
  सोलह: 16,
  सत्रह: 17,
  अठारह: 18,
  उन्नीस: 19,
  बीस: 20,
  पच्चीस: 25,
  तीस: 30,
  चालीस: 40,
  पचास: 50,
  सत्तर: 70,
  अस्सी: 80,
  नब्बे: 90,
};

/** Words that are numbers only next to a multiplier ("do" = two / "give", "saath" = sixty / "with"). */
const AMBIGUOUS: Record<string, number> = {
  do: 2,
  दो: 2,
  nau: 9,
  नौ: 9,
  saath: 60,
  साठ: 60,
};

/** Standalone fractional bases. */
const FRACTION_BASE: Record<string, number> = {
  dedh: 1.5,
  derh: 1.5,
  डेढ: 1.5,
  dhai: 2.5,
  dhaai: 2.5,
  adhai: 2.5,
  ढाई: 2.5,
  अढाई: 2.5,
};

/** Prefixes that modify the next base: saadhe 5 → 5.5, sawa 2 → 2.25, paune 2 → 1.75 */
const PREFIX: Record<string, (n: number) => number> = {
  saadhe: (n) => n + 0.5,
  sadhe: (n) => n + 0.5,
  saade: (n) => n + 0.5,
  साढे: (n) => n + 0.5,
  sawa: (n) => n + 0.25,
  sava: (n) => n + 0.25,
  सवा: (n) => n + 0.25,
  paune: (n) => n - 0.25,
  pone: (n) => n - 0.25,
  पौने: (n) => n - 0.25,
};

const HUNDRED = new Set(["sau", "so", "सौ", "hundred"]);
const THOUSAND = new Set(["hazaar", "hazar", "hajar", "hajaar", "hazzar", "हजार", "thousand"]);
const LAKH = new Set(["lakh", "lac", "lakhs", "लाख"]);
const FILLER = new Set([
  "rupaye",
  "rupay",
  "rupees",
  "rupee",
  "rupaiya",
  "rupiya",
  "रुपये",
  "रुपए",
  "रूपये",
]);

function multiplierOf(token: string | undefined): number | undefined {
  if (token === undefined) return undefined;
  if (HUNDRED.has(token)) return 100;
  if (THOUSAND.has(token)) return 1000;
  if (LAKH.has(token)) return 100000;
  return undefined;
}

function isDigits(token: string): boolean {
  return /^\d+(\.\d+)?$/.test(token);
}

/** Value of a single base token, or undefined. `nextIsMultiplier` unlocks ambiguous words. */
function baseValue(
  token: string,
  nextIsMultiplier: boolean,
  afterPrefix: boolean,
): number | undefined {
  if (isDigits(token)) return Number(token);
  const b = BASE[token];
  if (b !== undefined) return b;
  const f = FRACTION_BASE[token];
  if (f !== undefined) return f;
  const a = AMBIGUOUS[token];
  if (a !== undefined && (nextIsMultiplier || afterPrefix)) return a;
  return undefined;
}

/**
 * Scan tokens and return every number span found. "so" (100) is only read as a
 * multiplier after a number, so the English word "so" alone is ignored.
 */
export function findNumbers(tokens: readonly string[]): NumberSpan[] {
  const spans: NumberSpan[] = [];
  let i = 0;
  while (i < tokens.length) {
    const span = readNumber(tokens, i);
    if (span) {
      spans.push(span);
      i = span.end;
    } else {
      i++;
    }
  }
  return spans;
}

function readNumber(tokens: readonly string[], start: number): NumberSpan | undefined {
  let i = start;
  let total = 0;
  let group: number | undefined; // the part below one thousand being built
  let last: "none" | "base" | "hundred" | "big" = "none";
  let usedWords = false;

  while (i < tokens.length) {
    const tok = tokens[i] as string;
    const next = tokens[i + 1];

    const prefix = PREFIX[tok];
    if (prefix) {
      if (group !== undefined || next === undefined) break;
      // "sawa sau" / "saadhe hazaar": the prefix applies to an implied one.
      if (multiplierOf(next) !== undefined && next !== "so") {
        group = prefix(1);
        last = "base";
        usedWords = true;
        i += 1;
        continue;
      }
      const v = baseValue(next, multiplierOf(tokens[i + 2]) !== undefined, true);
      if (v === undefined) break;
      group = prefix(v);
      last = "base";
      usedWords = true;
      i += 2;
      continue;
    }

    const mult = multiplierOf(tok);
    if (mult !== undefined) {
      if (last === "none" && tok === "so") break; // the English word "so"
      if (last === "hundred" && mult === 100) break;
      if (mult === 100) {
        group = (group ?? 1) * 100;
        last = "hundred";
      } else {
        total += (group ?? 1) * mult;
        group = undefined;
        last = "big";
      }
      usedWords = true;
      i++;
      continue;
    }

    if (last !== "none" && FILLER.has(tok)) {
      i++;
      break;
    }

    const v = baseValue(tok, multiplierOf(next) !== undefined, false);
    if (v === undefined) break;
    if (last === "base") break; // two plain numbers in a row are two amounts
    if (last === "hundred" && v >= 100) break;
    group = (group ?? 0) + v;
    last = "base";
    if (!isDigits(tok)) usedWords = true;
    i++;
  }

  if (last === "none") return undefined;
  const value = Math.round((total + (group ?? 0)) * 100) / 100;
  if (value <= 0) return undefined;
  return { value, start, end: i, confidence: usedWords ? 0.85 : 1 };
}
