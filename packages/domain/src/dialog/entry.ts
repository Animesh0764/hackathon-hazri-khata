import { type InterpretContext, interpret } from "../interpret/parse";
import type { DraftEntry, DraftType, Interpretation, Question } from "../interpret/types";
import { LEX, matchPhraseAt } from "../lexicon";
import { rupees } from "../money";
import { findNumbers } from "../numbers/parse";
import { normalize, tokenize } from "../text/normalize";
import { buildWorkerIndex, findWorkerMentions } from "../workers/match";

/** Entries waiting for the owner's "haan", plus anything we still need to ask. */
export interface PendingTurn {
  entries: DraftEntry[];
  questions: Question[];
}

export type ReplyResult =
  /** confirmed and complete: write these */
  | { kind: "save"; turn: PendingTurn }
  /** something changed (answer, edit, more entries): read back / ask again */
  | { kind: "updated"; turn: PendingTurn }
  /** the owner wants a new worker added for an unknown name */
  | { kind: "add_worker"; name: string; turn: PendingTurn }
  /** "nahi" with nothing else: ask what to change */
  | { kind: "what_wrong"; turn: PendingTurn }
  | { kind: "discard" }
  | { kind: "repeat"; turn: PendingTurn }
  | { kind: "not_understood"; turn: PendingTurn };

export function startTurn(i: Interpretation): PendingTurn {
  return { entries: i.entries, questions: i.questions };
}

const has = (tokens: readonly string[], key: keyof typeof LEX) => {
  for (let i = 0; i < tokens.length; i++) if (matchPhraseAt(tokens, i, LEX[key])) return true;
  return false;
};

const isMoney = (t: DraftType | null) =>
  t === "advance" || t === "wage_paid" || t === "opening_balance" || t === null;

/** After a question is answered, re-run checks so no stale question survives. */
function settle(turn: PendingTurn): PendingTurn {
  const keys = new Set(turn.entries.map((e) => e.key));
  const questions = turn.questions.filter((q) => {
    if (!keys.has(q.entryKey)) return false;
    const e = turn.entries.find((x) => x.key === q.entryKey) as DraftEntry;
    switch (q.kind) {
      case "which_worker":
      case "unknown_worker":
        return e.workerId === null;
      case "money_type":
        return e.type === null;
      case "missing_amount":
      case "amount_choice":
        return e.amountPaise === null || q.kind === "amount_choice";
      default:
        return true;
    }
  });
  return { entries: turn.entries, questions };
}

function setWorker(turn: PendingTurn, workerText: string, workerId: string): PendingTurn {
  return settle({
    ...turn,
    entries: turn.entries.map((e) =>
      e.workerId === null && e.workerText === workerText
        ? { ...e, workerId, candidates: [workerId], confidence: { ...e.confidence, worker: 1 } }
        : e,
    ),
  });
}

/** Resolve an unknown name after the UI created the worker. */
export function resolveNewWorker(
  turn: PendingTurn,
  workerText: string,
  workerId: string,
): PendingTurn {
  return setWorker(turn, workerText, workerId);
}

/**
 * Handles whatever the owner says while entries are waiting for confirmation:
 * answers to our question, "haan", edits, removals, more entries, or "ruko".
 */
export function handleReply(turn: PendingTurn, text: string, ctx: InterpretContext): ReplyResult {
  const tokens = tokenize(normalize(text));
  if (!tokens.length) return { kind: "not_understood", turn };

  if (has(tokens, "stop")) return { kind: "discard" };
  if (has(tokens, "repeat")) return { kind: "repeat", turn };

  const q = turn.questions[0];
  if (q) {
    const answered = answerQuestion(turn, q, tokens, ctx);
    if (answered) return answered;
  }

  const nums = findNumbers(tokens);
  const index = buildWorkerIndex(ctx.workers);
  const mentions = findWorkerMentions(tokens, index);
  const namedIds = new Set(
    mentions.flatMap((m) => (m.candidates.length === 1 ? m.candidates : [])),
  );
  const targetOf = (pred: (e: DraftEntry) => boolean): DraftEntry | undefined => {
    const pool = turn.entries.filter(pred);
    const named = pool.filter((e) => e.workerId && namedIds.has(e.workerId));
    return (named.length ? named : pool).at(-1);
  };

  // Remove: "Sunita wala hatao", "hatao"
  if (has(tokens, "remove")) {
    const drop = namedIds.size
      ? turn.entries.filter((e) => e.workerId && namedIds.has(e.workerId))
      : turn.entries.slice(-1);
    const keys = new Set(drop.map((e) => e.key));
    const next = settle({ ...turn, entries: turn.entries.filter((e) => !keys.has(e.key)) });
    return next.entries.length ? { kind: "updated", turn: next } : { kind: "discard" };
  }

  const saysNo = has(tokens, "no");
  const saysYes = !saysNo && has(tokens, "yes");

  // Edit amount: "nahi 400 tha", "Sunita ko 400"
  if (
    nums.length &&
    (saysNo || (mentions.length && !has(tokens, "gave") && !has(tokens, "advance")))
  ) {
    const target = targetOf((e) => isMoney(e.type));
    if (target) {
      const amountPaise = rupees((nums.at(-1) as { value: number }).value);
      return {
        kind: "updated",
        turn: settle({
          ...turn,
          entries: turn.entries.map((e) =>
            e.key === target.key
              ? { ...e, amountPaise, confidence: { ...e.confidence, amount: 1 } }
              : e,
          ),
        }),
      };
    }
  }

  // Edit attendance: "nahi, Raju poora din tha" / "galat, half day"
  if (saysNo) {
    const newType = attendanceIn(tokens);
    if (newType) {
      const target = targetOf((e) => !isMoney(e.type));
      if (target) {
        return {
          kind: "updated",
          turn: {
            ...turn,
            entries: turn.entries.map((e) => (e.key === target.key ? { ...e, type: newType } : e)),
          },
        };
      }
    }
    if (tokens.length <= 2) return { kind: "what_wrong", turn };
  }

  if (saysYes && tokens.length <= 4) {
    if (turn.questions.length) return { kind: "not_understood", turn };
    return { kind: "save", turn };
  }

  // More entries: "aur Mohan bhi aaya"
  const more = interpret(text, ctx);
  if (more.intent === "entries" && more.entries.length) {
    const offset = turn.entries.length + turn.questions.length + 100;
    const renamed = more.entries.map((e, i) => ({ ...e, key: `m${offset + i}` }));
    const keyMap = new Map(more.entries.map((e, i) => [e.key, `m${offset + i}`]));
    return {
      kind: "updated",
      turn: {
        entries: [...turn.entries, ...renamed],
        questions: [
          ...turn.questions,
          ...more.questions.map((x) => ({ ...x, entryKey: keyMap.get(x.entryKey) ?? x.entryKey })),
        ],
      },
    };
  }

  if (saysYes) {
    if (turn.questions.length) return { kind: "not_understood", turn };
    return { kind: "save", turn };
  }
  return { kind: "not_understood", turn };
}

function attendanceIn(tokens: readonly string[]): DraftType | undefined {
  if (has(tokens, "half")) return "half_day";
  if (has(tokens, "absent")) return "absent";
  if (has(tokens, "extra")) return "extra_day";
  const full = tokens.some((t) => ["poora", "pura", "full", "पूरा"].includes(t));
  if (full || has(tokens, "present")) return "present";
  return undefined;
}

function answerQuestion(
  turn: PendingTurn,
  q: Question,
  tokens: readonly string[],
  ctx: InterpretContext,
): ReplyResult | undefined {
  const entry = turn.entries.find((e) => e.key === q.entryKey);
  if (!entry) return undefined;

  switch (q.kind) {
    case "which_worker": {
      const candidates = ctx.workers.filter((w) => q.options.includes(w.id));
      // "pehla" / "doosra" (first / second)
      const ordinal = tokens.find((t) =>
        ["pehla", "pehle", "pahla", "first", "पहला", "doosra", "dusra", "second", "दूसरा"].includes(
          t,
        ),
      );
      if (ordinal) {
        const idx = ["pehla", "pehle", "pahla", "first", "पहला"].includes(ordinal) ? 0 : 1;
        const pick = q.options[idx];
        if (pick) return { kind: "updated", turn: setWorker(turn, entry.workerText, pick) };
      }
      const ms = findWorkerMentions(tokens, buildWorkerIndex(candidates));
      const unique = ms.find((m) => m.candidates.length === 1);
      if (unique)
        return {
          kind: "updated",
          turn: setWorker(turn, entry.workerText, unique.candidates[0] as string),
        };
      // nickname words alone ("bada"): match against nickname phrases containing them
      const word = candidates.filter((w) =>
        (w.nicknames ?? []).some((n) =>
          tokenize(normalize(n)).some(
            (t) => tokens.includes(t) && t !== tokenize(normalize(entry.workerText))[0],
          ),
        ),
      );
      if (word.length === 1)
        return {
          kind: "updated",
          turn: setWorker(turn, entry.workerText, (word[0] as { id: string }).id),
        };
      return undefined;
    }
    case "unknown_worker": {
      if (has(tokens, "remove") || (has(tokens, "no") && tokens.length <= 2)) {
        const next = settle({
          ...turn,
          entries: turn.entries.filter(
            (e) => e.workerText !== entry.workerText || e.workerId !== null,
          ),
        });
        return next.entries.length ? { kind: "updated", turn: next } : { kind: "discard" };
      }
      // "nahi, Raju tha" → it was an existing worker
      const ms = findWorkerMentions(tokens, buildWorkerIndex(ctx.workers)).filter(
        (m) => m.candidates.length === 1,
      );
      if (ms.length)
        return {
          kind: "updated",
          turn: setWorker(turn, entry.workerText, ms[0]?.candidates[0] as string),
        };
      if (has(tokens, "yes") || has(tokens, "newWorker"))
        return { kind: "add_worker", name: entry.workerText, turn };
      return undefined;
    }
    case "money_type": {
      const type: DraftType | undefined = has(tokens, "advance")
        ? "advance"
        : has(tokens, "wagePaid")
          ? "wage_paid"
          : undefined;
      if (!type) return undefined;
      return {
        kind: "updated",
        turn: settle({
          ...turn,
          entries: turn.entries.map((e) =>
            e.key === entry.key ? { ...e, type, confidence: { ...e.confidence, type: 1 } } : e,
          ),
        }),
      };
    }
    case "missing_amount":
    case "amount_choice": {
      const n = findNumbers(tokens).at(-1);
      if (!n) return undefined;
      const amountPaise = rupees(n.value);
      const next: PendingTurn = {
        entries: turn.entries.map((e) =>
          e.key === entry.key
            ? { ...e, amountPaise, confidence: { ...e.confidence, amount: 1 } }
            : e,
        ),
        questions: turn.questions.filter((x) => x !== q),
      };
      return { kind: "updated", turn: settle(next) };
    }
    case "future_date":
      return undefined;
  }
}

/**
 * Chooses the best reading across speech-recogniser alternatives. When the top two
 * readings agree on everything except one amount, ask which amount was meant.
 */
export function pickBest(alternatives: readonly string[], ctx: InterpretContext): Interpretation {
  const readings = alternatives.filter((a) => a.trim()).map((a) => interpret(a, ctx));
  if (!readings.length) return interpret("", ctx);
  const sorted = [...readings].sort((a, b) => b.score - a.score);
  const best = sorted[0] as Interpretation;
  const second = sorted.find(
    (r) => r !== best && r.intent === "entries" && r.entries.length === best.entries.length,
  );
  if (best.intent === "entries" && second && second.score >= best.score - 0.15) {
    const diffs = best.entries
      .map((e, i) => ({ e, o: second.entries[i] as DraftEntry }))
      .filter(
        ({ e, o }) =>
          e.workerId === o.workerId &&
          e.type === o.type &&
          e.amountPaise !== null &&
          o.amountPaise !== null &&
          e.amountPaise !== o.amountPaise,
      );
    const sameOtherwise = best.entries.every((e, i) => {
      const o = second.entries[i] as DraftEntry;
      return e.workerId === o.workerId && e.type === o.type;
    });
    if (sameOtherwise && diffs.length === 1) {
      const { e, o } = diffs[0] as { e: DraftEntry; o: DraftEntry };
      return {
        ...best,
        questions: [
          ...best.questions,
          {
            kind: "amount_choice",
            entryKey: e.key,
            options: [String(e.amountPaise), String(o.amountPaise)],
          },
        ],
      };
    }
  }
  return best;
}
