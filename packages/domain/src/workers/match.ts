import { RESERVED, STOPWORDS } from "../lexicon";
import { editDistance, phoneticKey, phraseKey } from "../text/phonetic";

/** The minimum a matcher needs to know about a worker. */
export interface NamedWorker {
  id: string;
  /** Name as the owner said/typed it, any script ("Raju", "राजू", "Raju Yadav"). */
  name: string;
  /** Optional second-script form, e.g. Devanagari when name is Roman. */
  altName?: string | undefined;
  nicknames?: readonly string[] | undefined;
}

export interface WorkerMention {
  start: number;
  end: number;
  /** Worker ids that fit; more than one means "ask which one". */
  candidates: string[];
  /** 1 = exact phonetic match, lower for near misses */
  score: number;
  text: string;
}

interface KeyEntry {
  key: string; // space-joined phonetic keys
  words: number;
  workerId: string;
  /** full names and nicknames beat a bare first name */
  strength: number;
}

export interface WorkerIndex {
  entries: KeyEntry[];
  maxWords: number;
}

export function buildWorkerIndex(workers: readonly NamedWorker[]): WorkerIndex {
  const entries: KeyEntry[] = [];
  const add = (phrase: string | undefined, workerId: string, strength: number) => {
    if (!phrase) return;
    const key = phraseKey(phrase);
    if (!key) return;
    const words = key.split(" ").length;
    if (!entries.some((e) => e.key === key && e.workerId === workerId)) {
      entries.push({ key, words, workerId, strength });
    }
  };
  for (const w of workers) {
    for (const full of [w.name, w.altName]) {
      add(full, w.id, 1);
      // first name on its own ("Raju" for "Raju Yadav")
      const first = full?.trim().split(/\s+/)[0];
      if (first && first !== full?.trim()) add(first, w.id, 0.9);
    }
    for (const n of w.nicknames ?? []) add(n, w.id, 1);
  }
  const maxWords = entries.reduce((m, e) => Math.max(m, e.words), 1);
  return { entries, maxWords };
}

function isCandidateToken(tok: string): boolean {
  if (!tok || tok === ",") return false;
  if (/^\d/.test(tok)) return false;
  if (STOPWORDS.has(tok)) return false;
  return true;
}

/**
 * Finds worker names in a token list. Longer phrases (nicknames like "bada raju") win
 * over single words; exact phonetic matches win over one-letter-off matches.
 */
export function findWorkerMentions(tokens: readonly string[], index: WorkerIndex): WorkerMention[] {
  const mentions: WorkerMention[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i] as string;
    if (!isCandidateToken(tok)) {
      i++;
      continue;
    }
    const found = matchAt(tokens, i, index);
    if (found) {
      mentions.push(found);
      i = found.end;
    } else {
      i++;
    }
  }
  return mentions;
}

function matchAt(
  tokens: readonly string[],
  i: number,
  index: WorkerIndex,
): WorkerMention | undefined {
  // 1) exact phonetic match, longest phrase first
  for (let len = Math.min(index.maxWords, tokens.length - i); len >= 1; len--) {
    const slice = tokens.slice(i, i + len);
    if (slice.some((t) => !isCandidateToken(t) && !(len > 1 && STOPWORDS.has(t)))) continue;
    const key = slice.map(phoneticKey).join(" ");
    const hits = index.entries.filter((e) => e.words === len && e.key === key);
    if (hits.length) return toMention(tokens, i, i + len, hits, 1);
  }

  // 2) near miss on a single word (recogniser spelling noise), only for longer keys
  const tok = tokens[i] as string;
  if (RESERVED.has(tok)) return undefined;
  const key = phoneticKey(tok);
  if (key.length < 4) return undefined;
  const near = index.entries.filter(
    (e) => e.words === 1 && e.key.length >= 4 && editDistance(e.key, key) === 1,
  );
  if (near.length) return toMention(tokens, i, i + 1, near, 0.75);
  return undefined;
}

function toMention(
  tokens: readonly string[],
  start: number,
  end: number,
  hits: KeyEntry[],
  baseScore: number,
): WorkerMention {
  const best = Math.max(...hits.map((h) => h.strength));
  // Everyone who answers to this name is a candidate: "Raju" with both "Raju" and
  // "Raju Kumar" on the list must be asked about, not guessed.
  const ids = [...new Set(hits.map((h) => h.workerId))];
  return {
    start,
    end,
    candidates: ids,
    score: baseScore * best,
    text: tokens.slice(start, end).join(" "),
  };
}
