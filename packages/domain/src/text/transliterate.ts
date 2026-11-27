/**
 * Lightweight Devanagari → Latin transliteration, tuned for matching (not for display).
 *
 * "राजू" → "raajuu", "सुनीता" → "suniitaa", "मोहन" → "mohan".
 * Word-final inherent "a" is dropped (schwa deletion), which is how names are spoken.
 */

const VOWELS: Record<string, string> = {
  अ: "a",
  आ: "aa",
  इ: "i",
  ई: "ii",
  उ: "u",
  ऊ: "uu",
  ऋ: "ri",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
  ऑ: "o",
};

const MATRAS: Record<string, string> = {
  "ा": "aa", // ा
  "ि": "i", // ि
  "ी": "ii", // ी
  "ु": "u", // ु
  "ू": "uu", // ू
  "ृ": "ri", // ृ
  "े": "e", // े
  "ै": "ai", // ै
  "ो": "o", // ो
  "ौ": "au", // ौ
  "ॉ": "o", // ॉ
};

const CONSONANTS: Record<string, string> = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "n",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "n",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "ph",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
};

const VIRAMA = "्";
const ANUSVARA = "ं";
const VISARGA = "ः";

export function transliterate(input: string): string {
  return input
    .split(/(\s+)/)
    .map((part) => (/\s/.test(part) ? part : transliterateWord(part)))
    .join("");
}

function transliterateWord(word: string): string {
  const chars = [...word.normalize("NFC")];
  let out = "";
  let pendingSchwa = false; // a consonant was emitted and is still waiting for its vowel

  for (const ch of chars) {
    const consonant = CONSONANTS[ch];
    if (consonant !== undefined) {
      if (pendingSchwa) out += "a";
      out += consonant;
      pendingSchwa = true;
      continue;
    }
    const matra = MATRAS[ch];
    if (matra !== undefined) {
      out += matra;
      pendingSchwa = false;
      continue;
    }
    if (ch === VIRAMA) {
      pendingSchwa = false;
      continue;
    }
    if (ch === ANUSVARA) {
      if (pendingSchwa) out += "a";
      out += "n";
      pendingSchwa = false;
      continue;
    }
    if (ch === VISARGA) {
      if (pendingSchwa) out += "a";
      out += "h";
      pendingSchwa = false;
      continue;
    }
    const vowel = VOWELS[ch];
    if (vowel !== undefined) {
      if (pendingSchwa) out += "a";
      out += vowel;
      pendingSchwa = false;
      continue;
    }
    // Latin letters, digits and anything else pass through.
    if (pendingSchwa) out += "a";
    out += ch;
    pendingSchwa = false;
  }
  // Word-final schwa is not pronounced: मोहन → "mohan", not "mohana".
  return out;
}
