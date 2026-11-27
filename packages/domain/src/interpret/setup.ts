import type { PayType } from "../ledger/types";
import { LEX, matchPhraseAt, RESERVED, STOPWORDS } from "../lexicon";
import { rupees } from "../money";
import { findNumbers } from "../numbers/parse";
import { isDevanagari, normalize, tokenize } from "../text/normalize";
import type { WorkerDraft } from "./types";

/** Words that appear while describing staff but are never part of a name. */
const SETUP_FILLER = new Set(
  [
    "mere",
    "mera",
    "meri",
    "paas",
    "pass",
    "saath",
    "sath",
    "log",
    "aadmi",
    "jan",
    "hain",
    "kaam",
    "kam",
    "karta",
    "karti",
    "karte",
    "milta",
    "milti",
    "milte",
    "leta",
    "leti",
    "lete",
    "deta",
    "deti",
    "dete",
    "naam",
    "worker",
    "workers",
    "ladka",
    "ladki",
    "helper",
    "majdoor",
    "staff",
    "per",
    "har",
    "rupaye",
    "rupay",
    "paisa",
    "paise",
    "salary",
    "tankhwah",
    "dihadi",
    "hai",
    "hu",
    "hoon",
    "main",
    "मेरे",
    "मेरा",
    "पास",
    "साथ",
    "लोग",
    "आदमी",
    "हैं",
    "काम",
    "करता",
    "करती",
    "करते",
    "मिलता",
    "मिलती",
    "मिलते",
    "नाम",
    "वर्कर",
    "लड़का",
    "लड़की",
    "हेल्पर",
    "रुपये",
    "पैसा",
    "पैसे",
    "सैलरी",
    "तनख्वाह",
  ].map(normalize),
);

const COUNT_WORDS = new Set(["log", "aadmi", "jan", "workers", "लोग", "आदमी", "जन"]);

/** Title case for Roman names; Devanagari stays as spoken. */
export function displayName(raw: string): string {
  const s = raw.trim().replace(/\s+/g, " ");
  if (isDevanagari(s)) return s;
  return s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

function isNameToken(t: string): boolean {
  if (t === "," || STOPWORDS.has(t) || SETUP_FILLER.has(t)) return false;
  if (/^\d/.test(t)) return false;
  if (findNumbers([t]).length) return false;
  if (RESERVED.has(t)) return false;
  return true;
}

/**
 * "Raju 600 roz, Sunita 12 hazaar mahina, aur Mohan" → three drafts.
 * Name words come first, then an amount and a pay word in any order. When the pay word is
 * missing it is guessed from the amount (≥ ₹3,000 is a monthly salary) and flagged.
 */
export function parseWorkerList(text: string, keyPrefix = "w"): WorkerDraft[] {
  const tokens = tokenize(normalize(text));
  const drafts: WorkerDraft[] = [];
  let cur: { name: string[]; payType: PayType | null; amount: number | null } | undefined;
  let n = 0;

  const flush = () => {
    if (cur?.name.length) {
      let payType = cur.payType;
      let guessed = false;
      if (!payType && cur.amount !== null) {
        payType = cur.amount >= 3000 ? "monthly" : "daily";
        guessed = true;
      }
      drafts.push({
        key: `${keyPrefix}${n++}`,
        name: displayName(cur.name.join(" ")),
        payType,
        ratePaise: cur.amount === null ? null : rupees(cur.amount),
        payTypeGuessed: guessed,
      });
    }
    cur = undefined;
  };

  const numbers = findNumbers(tokens);
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i] as string;

    const num = numbers.find((x) => x.start === i);
    if (num) {
      const after = tokens[num.end];
      if (after !== undefined && COUNT_WORDS.has(after)) {
        i = num.end + 1; // "teen log" — a head count, not a wage
        continue;
      }
      if (cur && cur.amount === null) cur.amount = num.value;
      else if (cur) {
        // a second amount for the same name is ignored; owners correct it on the card
      }
      i = num.end;
      continue;
    }

    const monthly = matchPhraseAt(tokens, i, LEX.monthly);
    const daily = matchPhraseAt(tokens, i, LEX.daily);
    if (monthly || daily) {
      if (cur) cur.payType = monthly >= daily ? "monthly" : "daily";
      i += Math.max(monthly, daily);
      continue;
    }

    if (isNameToken(t)) {
      // a name after this worker already has an amount (or a pay word) starts the next worker
      if (cur && (cur.amount !== null || cur.payType !== null)) flush();
      if (!cur) cur = { name: [], payType: null, amount: null };
      cur.name.push(t);
      i++;
      continue;
    }

    if (t === "," || t === "aur" || t === "और") {
      if (cur?.name.length) flush();
    }
    i++;
  }
  flush();
  return drafts;
}

/**
 * "Main Rakesh, Rakesh Press Wala" → { ownerName: "Rakesh", shopName: "Rakesh Press Wala" }
 * "मेरा नाम राकेश है, दुकान राकेश प्रेस" → { ownerName: "राकेश", shopName: "राकेश प्रेस" }
 */
export function parseOwner(text: string): { ownerName: string; shopName: string } {
  const drop = new Set(
    [
      "main",
      "mai",
      "mein",
      "mera",
      "meri",
      "naam",
      "hai",
      "hoon",
      "hu",
      "hun",
      "aur",
      "dukaan",
      "dukan",
      "shop",
      "ka",
      "ki",
      "my",
      "name",
      "is",
      "i",
      "am",
      "मैं",
      "मेरा",
      "मेरी",
      "नाम",
      "है",
      "हूं",
      "हूँ",
      "और",
      "दुकान",
      "का",
      "की",
    ].map(normalize),
  );
  const raw = text.replace(/[।.]/g, ",");
  const parts = raw
    .split(/,|\bdukaan\b|\bdukan\b|दुकान|\bshop\b/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const clean = (p: string) =>
    p
      .split(/\s+/)
      .filter((w) => !drop.has(normalize(w)))
      .join(" ");
  const ownerName = displayName(clean(parts[0] ?? ""));
  const shopName = displayName(clean(parts.slice(1).join(" ")));
  return { ownerName, shopName };
}
