import { findDate, type ISODate, weekday } from "../dates/resolve";
import type { MoneyType } from "../ledger/types";
import { LEX, type LexKey, matchPhraseAt, RESERVED, STOPWORDS } from "../lexicon";
import { rupees } from "../money";
import { findNumbers, type NumberSpan } from "../numbers/parse";
import { normalize, tokenize } from "../text/normalize";
import { buildWorkerIndex, findWorkerMentions, type NamedWorker } from "../workers/match";
import type { DraftEntry, DraftType, Interpretation, Question } from "./types";

export interface InterpretWorker extends NamedWorker {
  weeklyOff?: number | null | undefined;
  active?: boolean | undefined;
}

export interface InterpretContext {
  workers: readonly InterpretWorker[];
  today: ISODate;
  /** money with no type word ("Raju ka 1500") — used by the setup "old dues" step */
  defaultMoneyType?: MoneyType | undefined;
}

interface Span {
  start: number;
  end: number;
}

type Subject =
  | (Span & { kind: "worker"; ids: string[]; score: number; text: string })
  | (Span & { kind: "unknown"; text: string })
  | (Span & { kind: "all" | "rest"; text: string });

const JOINERS = new Set([
  "aur",
  "और",
  "or",
  "and",
  "bhi",
  "भी",
  "ko",
  "को",
  "ne",
  "ने",
  "ka",
  "का",
  "ki",
  "की",
  "dono",
  "teeno",
  "tino",
  "chaaro",
  "charo",
  "दोनों",
  "तीनों",
  "चारों",
]);
const MONEY_LABELS = new Set([
  "kharcha",
  "kharchi",
  "udhaar",
  "udhar",
  "peshgi",
  "karz",
  "खर्चा",
  "खर्ची",
  "उधार",
  "पेशगी",
  "कर्ज",
]);

/** All non-overlapping occurrences of a lexicon key in tokens[a, b). */
function spansOf(tokens: readonly string[], a: number, b: number, key: LexKey): Span[] {
  const out: Span[] = [];
  for (let i = a; i < b; i++) {
    const len = matchPhraseAt(tokens, i, LEX[key]);
    if (len && i + len <= b) {
      out.push({ start: i, end: i + len });
      i += len - 1;
    }
  }
  return out;
}

const isMeaningful = (t: string) => t !== "," && !STOPWORDS.has(t) && !JOINERS.has(t);

export function interpret(text: string, ctx: InterpretContext): Interpretation {
  const tokens = tokenize(normalize(text));
  const used = new Array<boolean>(tokens.length).fill(false);
  const mark = (s: Span) => {
    for (let i = s.start; i < s.end; i++) used[i] = true;
  };
  const index = buildWorkerIndex(ctx.workers);
  const active = ctx.workers.filter((w) => w.active !== false);

  const finish = (
    partial: Omit<Interpretation, "score" | "unparsed" | "interpreter">,
  ): Interpretation => {
    const meaningful = tokens.map((t, i) => ({ t, i })).filter(({ t }) => isMeaningful(t));
    const unparsed = meaningful.filter(({ i }) => !used[i]).map(({ t }) => t);
    const coverage = meaningful.length
      ? (meaningful.length - unparsed.length) / meaningful.length
      : 0;
    let confidence = 1;
    if (partial.entries.length) {
      confidence =
        partial.entries.reduce(
          (s, e) => s + Math.min(e.confidence.worker, e.confidence.type, e.confidence.amount),
          0,
        ) / partial.entries.length;
    }
    const understood = partial.intent === "unknown" ? 0 : coverage * confidence;
    return {
      ...partial,
      score: Math.round(understood * 100) / 100,
      unparsed,
      interpreter: "rules",
    };
  };

  if (!tokens.length) {
    return finish({ intent: "unknown", entries: [], questions: [], queryWorkerIds: [] });
  }

  // ---- Questions about pay: "Raju ka is mahine kitna bana?" ----
  const q = spansOf(tokens, 0, tokens.length, "question");
  if (q.length) {
    q.forEach(mark);
    const ms = findWorkerMentions(tokens, index);
    for (const m of ms) mark(m);
    for (let i = 0; i < tokens.length; i++) {
      if (["is", "इस", "mahine", "महीने", "ab", "tak", "अब", "तक"].includes(tokens[i] as string))
        used[i] = true;
    }
    return finish({
      intent: "query",
      entries: [],
      questions: [],
      queryWorkerIds: [...new Set(ms.flatMap((m) => m.candidates))],
    });
  }

  // ---- Entries ----
  const entries: DraftEntry[] = [];
  const questions: Question[] = [];
  let nextKey = 0;
  let dateCtx: { date: ISODate; text?: string } = { date: ctx.today };
  let lastSubjects: Subject[] = [];
  const restGroups: { attendance: DraftType; date: ISODate; dateText?: string }[] = [];
  const mentionedIds = new Set<string>();

  // Split into comma clauses.
  const clauses: Span[] = [];
  let cs = 0;
  for (let i = 0; i <= tokens.length; i++) {
    if (i === tokens.length || tokens[i] === ",") {
      if (i > cs) clauses.push({ start: cs, end: i });
      cs = i + 1;
    }
  }

  let carried: Subject[] = []; // "Raju, Sunita, Mohan teeno aaye": names waiting for a predicate
  for (const clause of clauses) {
    const subjects = findSubjects(tokens, clause, index);
    const hasPredicate = predicateSignal(tokens, clause.start, clause.end);

    if (subjects.length && !hasPredicate) {
      carried.push(...subjects);
      for (const sub of subjects) mark(sub);
      continue;
    }
    if (carried.length && subjects.length) {
      subjects.unshift(...carried);
      carried = [];
    } else if (carried.length && hasPredicate) {
      processGroup(carried, clause.start, clause.end);
      lastSubjects = carried;
      carried = [];
      continue;
    }

    if (!subjects.length) {
      if (!hasPredicate) continue;
      const unknown = findUnknownName(tokens, clause);
      if (unknown) subjects.push(unknown);
      else if (lastSubjects.length) {
        // "Raju aaya, 500 advance bhi diya" → second clause is still about Raju
        processGroup(lastSubjects, clause.start, clause.end);
        continue;
      } else continue;
    }

    // Tokens before the first subject may carry the date ("kal Raju nahi aaya").
    const lead = subjects.find((x) => x.start >= clause.start) as Subject;
    if (lead && lead.start > clause.start) {
      const d = findDate(tokens.slice(clause.start, lead.start), ctx.today);
      if (d) {
        dateCtx = { date: d.date, text: d.source };
        mark({ start: clause.start + d.start, end: clause.start + d.end });
      }
    }

    let pending: Subject[] = [];
    for (let k = 0; k < subjects.length; k++) {
      const s = subjects[k] as Subject;
      const predEnd = k + 1 < subjects.length ? (subjects[k + 1] as Subject).start : clause.end;
      pending.push(s);
      if (s.start < clause.start) continue; // carried from an earlier clause
      const hasContent = tokens.slice(s.end, predEnd).some((t) => isMeaningful(t));
      if (!hasContent && k + 1 < subjects.length) {
        // "Raju aur Mohan nahi aaye": subjects share the next predicate
        for (let i = s.end; i < predEnd; i++) if (JOINERS.has(tokens[i] as string)) used[i] = true;
        continue;
      }
      processGroup(pending, s.end, predEnd);
      lastSubjects = pending;
      pending = [];
    }
  }

  // "baaki sab aaye": everyone not named elsewhere in the sentence
  for (const g of restGroups) {
    for (const w of active) {
      if (mentionedIds.has(w.id)) continue;
      entries.push(
        makeEntry(
          { workerId: w.id, workerText: w.name, candidates: [w.id] },
          g.attendance,
          g.date,
          g.dateText,
          null,
        ),
      );
    }
  }

  return finish({
    intent: entries.length ? "entries" : "unknown",
    entries,
    questions,
    queryWorkerIds: [],
  });

  // ---------------------------------------------------------------------------

  function makeEntry(
    who: { workerId: string | null; workerText: string; candidates: string[]; score?: number },
    type: DraftType | null,
    date: ISODate,
    dateText: string | undefined,
    amount: NumberSpan | null,
    label?: string,
  ): DraftEntry {
    const key = `d${nextKey++}`;
    const isMoneyType = type === "advance" || type === "wage_paid" || type === "opening_balance";
    return {
      key,
      workerId: who.workerId,
      workerText: who.workerText,
      candidates: who.candidates,
      type,
      date,
      dateText,
      amountPaise: amount ? rupees(amount.value) : null,
      label,
      confidence: {
        worker: who.workerId ? (who.score ?? 1) : 0.5,
        type: type ? 1 : 0.4,
        amount: amount ? amount.confidence : isMoneyType ? 0.3 : 1,
      },
    };
  }

  function processGroup(subjects: Subject[], a: number, b: number) {
    for (const s of subjects) mark(s);

    // date inside the predicate wins and becomes the context for later clauses
    const d = findDate(tokens.slice(a, b), ctx.today);
    if (d) {
      dateCtx = { date: d.date, text: d.source };
      mark({ start: a + d.start, end: a + d.end });
    }
    const date = dateCtx.date;
    const dateText = dateCtx.text;

    const attendance = readAttendance(a, b);
    const money = readMoney(a, b, Boolean(attendance));

    for (const s of subjects) {
      if (s.kind === "all" || s.kind === "rest") {
        if (!attendance) continue;
        if (s.kind === "rest") {
          restGroups.push({ attendance: attendance.type, date, ...(dateText ? { dateText } : {}) });
        } else {
          for (const w of active) {
            entries.push(
              makeEntry(
                { workerId: w.id, workerText: w.name, candidates: [w.id] },
                attendance.type,
                date,
                dateText,
                null,
              ),
            );
          }
        }
        continue;
      }

      const who =
        s.kind === "worker"
          ? {
              workerId: s.ids.length === 1 ? (s.ids[0] as string) : null,
              workerText: s.text,
              candidates: s.ids,
              score: s.score,
            }
          : { workerId: null, workerText: s.text, candidates: [] };
      if (s.kind === "worker") for (const id of s.ids) mentionedIds.add(id);

      if (attendance) {
        let type = attendance.type;
        // Coming in on the weekly off ("Sunday ko bhi aaya") is an extra day.
        if (type === "present" && who.workerId) {
          const w = ctx.workers.find((x) => x.id === who.workerId);
          if (w?.weeklyOff !== undefined && w.weeklyOff !== null && weekday(date) === w.weeklyOff)
            type = "extra_day";
        }
        const e = makeEntry(who, type, date, dateText, null);
        entries.push(e);
        addQuestions(e, s);
      }
      for (const m of money) {
        const e = makeEntry(who, m.type, date, dateText, m.amount, m.label);
        entries.push(e);
        addQuestions(e, s);
      }
    }
  }

  function addQuestions(e: DraftEntry, s: Subject) {
    // One "which Raju?" / "who is Sonu?" per spoken name; the answer fixes every entry for it.
    const askedFor = (kind: Question["kind"]) =>
      questions.some(
        (q) =>
          q.kind === kind && entries.find((x) => x.key === q.entryKey)?.workerText === e.workerText,
      );
    if (s.kind === "worker" && s.ids.length > 1 && !askedFor("which_worker")) {
      questions.push({ kind: "which_worker", entryKey: e.key, options: s.ids });
    }
    if (s.kind === "unknown" && !askedFor("unknown_worker")) {
      questions.push({ kind: "unknown_worker", entryKey: e.key, options: [] });
    }
    if (e.type === null)
      questions.push({ kind: "money_type", entryKey: e.key, options: ["advance", "wage_paid"] });
    if (
      (e.type === "advance" || e.type === "wage_paid" || e.type === "opening_balance") &&
      e.amountPaise === null
    ) {
      questions.push({ kind: "missing_amount", entryKey: e.key, options: [] });
    }
  }

  function readAttendance(a: number, b: number): { type: DraftType; soft: boolean } | undefined {
    const absent = spansOf(tokens, a, b, "absent");
    if (absent.length) {
      absent.forEach(mark);
      return { type: "absent", soft: false };
    }
    const half = spansOf(tokens, a, b, "half");
    if (half.length) {
      half.forEach(mark);
      spansOf(tokens, a, b, "present").forEach(mark); // "half day aaya"
      return { type: "half_day", soft: false };
    }
    const extra = spansOf(tokens, a, b, "extra");
    if (extra.length) {
      extra.forEach(mark);
      const soft = extra.every((s) => tokens[s.start] === "bhi" || tokens[s.start] === "भी");
      return { type: soft ? "present" : "extra_day", soft };
    }
    const present = spansOf(tokens, a, b, "present");
    if (present.length) {
      present.forEach(mark);
      // "nahi" anywhere next to a present verb still means absent ("aaya nahi")
      for (let i = a; i < b; i++) {
        const t = tokens[i] as string;
        if (t === "nahi" || t === "nahin" || t === "नहीं" || t === "na") {
          used[i] = true;
          return { type: "absent", soft: false };
        }
      }
      return { type: "present", soft: false };
    }
    return undefined;
  }

  function readMoney(
    a: number,
    b: number,
    hasAttendance: boolean,
  ): { type: DraftType | null; amount: NumberSpan | null; label?: string }[] {
    const slice = tokens.slice(a, b);
    const nums = findNumbers(slice).map((n) => ({ ...n, start: n.start + a, end: n.end + a }));
    const adv = spansOf(tokens, a, b, "advance");
    const paid = spansOf(tokens, a, b, "wagePaid");
    const gave = spansOf(tokens, a, b, "gave");
    const out: { type: DraftType | null; amount: NumberSpan | null; label?: string }[] = [];

    const typeNear = (from: number, to: number): { type: DraftType | null; label?: string } => {
      const inRange = (s: Span) => s.start >= from && s.end <= to;
      const advHit = adv.find(inRange);
      if (advHit) {
        const word = tokens[advHit.start] as string;
        return { type: "advance", ...(MONEY_LABELS.has(word) ? { label: word } : {}) };
      }
      if (paid.find(inRange)) return { type: "wage_paid" };
      return { type: ctx.defaultMoneyType ?? null };
    };

    nums.forEach((n, i) => {
      const prevEnd = i > 0 ? (nums[i - 1] as NumberSpan).end : a;
      const nextStart = i + 1 < nums.length ? (nums[i + 1] as NumberSpan).start : b;
      // the type word usually follows the amount ("500 advance"), sometimes precedes it ("advance 500")
      let t = typeNear(n.end, nextStart);
      if (t.type === null || t.type === ctx.defaultMoneyType) {
        const before = typeNear(prevEnd, n.start);
        if (before.type !== null && before.type !== ctx.defaultMoneyType) t = before;
      }
      const hasMoneyWords = adv.length || paid.length || gave.length || ctx.defaultMoneyType;
      // "Mohan ko 300" (no money word) is still money; "Raju 2 din nahi aaya" is not.
      if (!hasMoneyWords && hasAttendance) return;
      mark(n);
      out.push({ type: t.type, amount: n, ...(t.label ? { label: t.label } : {}) });
    });

    adv.forEach(mark);
    paid.forEach(mark);
    gave.forEach(mark);

    // "Sunita ko advance diya" with no amount: ask how much
    if (!nums.length && (adv.length || paid.length)) {
      out.push({ type: adv.length ? "advance" : "wage_paid", amount: null });
    }
    return out;
  }
}

/** Any attendance/money word or a number in the range? */
function predicateSignal(tokens: readonly string[], a: number, b: number): boolean {
  for (const key of [
    "absent",
    "half",
    "extra",
    "present",
    "advance",
    "wagePaid",
    "gave",
  ] as const) {
    if (spansOf(tokens, a, b, key).length) return true;
  }
  return findNumbers(tokens.slice(a, b)).length > 0;
}

function findSubjects(
  tokens: readonly string[],
  clause: Span,
  index: ReturnType<typeof buildWorkerIndex>,
): Subject[] {
  const slice = tokens.slice(clause.start, clause.end);
  const subjects: Subject[] = [];
  const taken = new Array<boolean>(slice.length).fill(false);

  for (let i = 0; i < slice.length; i++) {
    const rest = matchPhraseAt(slice, i, LEX.everyoneElse);
    if (rest) {
      subjects.push({
        kind: "rest",
        start: clause.start + i,
        end: clause.start + i + rest,
        text: slice.slice(i, i + rest).join(" "),
      });
      for (let k = i; k < i + rest; k++) taken[k] = true;
      i += rest - 1;
      continue;
    }
    const all = matchPhraseAt(slice, i, LEX.everyone);
    if (all) {
      subjects.push({
        kind: "all",
        start: clause.start + i,
        end: clause.start + i + all,
        text: slice.slice(i, i + all).join(" "),
      });
      for (let k = i; k < i + all; k++) taken[k] = true;
      i += all - 1;
    }
  }

  for (const m of findWorkerMentions(slice, index)) {
    if (taken.slice(m.start, m.end).some(Boolean)) continue;
    subjects.push({
      kind: "worker",
      ids: m.candidates,
      score: m.score,
      text: m.text,
      start: clause.start + m.start,
      end: clause.start + m.end,
    });
  }
  return subjects.sort((x, y) => x.start - y.start);
}

/** "Sonu ko 500 diya" with no Sonu on the list: the first name-like word. */
function findUnknownName(tokens: readonly string[], clause: Span): Subject | undefined {
  for (let i = clause.start; i < clause.end; i++) {
    const t = tokens[i] as string;
    if (!isMeaningful(t) || RESERVED.has(t) || /^\d/.test(t)) continue;
    if (findNumbers([t]).length) continue;
    if (findDate([t], "2000-01-01")) continue;
    if (
      ["mahina", "mahine", "roz", "naya", "nayi", "new", "worker", "ladka", "ladki", "is"].includes(
        t,
      )
    )
      continue;
    return { kind: "unknown", start: i, end: i + 1, text: t };
  }
  return undefined;
}
