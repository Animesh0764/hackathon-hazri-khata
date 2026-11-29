import { findDate, type ISODate } from "../dates/resolve";
import { interpret } from "../interpret/parse";
import { parseOwner, parseWorkerList } from "../interpret/setup";
import type { WorkerDraft } from "../interpret/types";
import type { PayType } from "../ledger/types";
import { LEX, matchPhraseAt } from "../lexicon";
import { formatINR, type Paise, rupees } from "../money";
import { findNumbers } from "../numbers/parse";
import { normalize, tokenize } from "../text/normalize";
import { phoneticKey } from "../text/phonetic";
import { buildWorkerIndex, findWorkerMentions } from "../workers/match";
import { type Lang, PROMPTS } from "./prompts";

export type SetupStep = "owner" | "workers" | "worker_gaps" | "dues" | "rules" | "review" | "done";

export interface SetupRules {
  weeklyOff: number | null;
  deductionCapPct: number | null;
}

export interface SetupState {
  step: SetupStep;
  lang: Lang;
  ownerName: string;
  shopName: string;
  workers: WorkerDraft[];
  dues: { workerKey: string; amountPaise: Paise }[];
  rules: SetupRules;
}

export interface SetupOutput {
  state: SetupState;
  /** what to say and show next */
  say: string;
  /** true when the reply was not understood and the same question was repeated */
  retry?: boolean;
}

/** Delhi unskilled minimum wage (Apr 2025 notification), per day on 26 working days. */
export const DELHI_MIN_DAILY_WAGE_PAISE = rupees(710);

export function initialSetup(lang: Lang): SetupState {
  return {
    step: "owner",
    lang,
    ownerName: "",
    shopName: "",
    workers: [],
    dues: [],
    rules: { weeklyOff: 0, deductionCapPct: 50 },
  };
}

export function setupPrompt(s: SetupState): string {
  const P = PROMPTS[s.lang];
  switch (s.step) {
    case "owner":
      return s.ownerName ? P.askShop(s.ownerName) : P.askOwner;
    case "workers":
      return s.workers.length ? P.askMoreWorkers : P.askWorkers;
    case "worker_gaps": {
      const gap = s.workers.find((w) => w.ratePaise === null);
      return gap ? P.askRate(gap.name) : P.askMoreWorkers;
    }
    case "dues":
      return P.askDues;
    case "rules":
      return P.rules;
    case "review":
      return reviewText(s);
    case "done":
      return P.setupDone;
  }
}

export function payWords(w: WorkerDraft, lang: Lang): string {
  if (w.ratePaise === null) return lang === "hi" ? "पैसा नहीं बताया" : "pay not set";
  const amt = formatINR(w.ratePaise);
  if (lang === "hi") return w.payType === "monthly" ? `${amt} महीना` : `${amt} रोज़`;
  return w.payType === "monthly" ? `${amt} a month` : `${amt} a day`;
}

export function reviewText(s: SetupState): string {
  const hi = s.lang === "hi";
  const list = s.workers.map((w) => `${w.name}, ${payWords(w, s.lang)}`).join(hi ? "। " : ". ");
  const dues = s.dues
    .map((d) => {
      const w = s.workers.find((x) => x.key === d.workerKey);
      return w ? `${w.name} ${formatINR(d.amountPaise)}` : "";
    })
    .filter(Boolean)
    .join(", ");
  const duesText = dues ? (hi ? ` पुराना एडवांस: ${dues}।` : ` Old advances: ${dues}.`) : "";
  return `${list}${hi ? "।" : "."}${duesText} ${PROMPTS[s.lang].confirmTail}`;
}

const has = (tokens: readonly string[], key: keyof typeof LEX) => {
  for (let i = 0; i < tokens.length; i++) if (matchPhraseAt(tokens, i, LEX[key])) return true;
  return false;
};

const DONE_WORDS = new Set([
  "bas",
  "बस",
  "nahi",
  "नहीं",
  "no",
  "koi",
  "कोई",
  "that's",
  "all",
  "done",
  "itne",
  "itna",
  "इतने",
]);

const SKIP_WORDS = new Set(
  ["aage", "आगे", "skip", "next", "chhodo", "छोड़ो", "chodo"].map((w) => normalize(w)),
);

/** Pure step function: current state + what the owner said → next state + what to say. */
export function setupReply(state: SetupState, text: string, today: ISODate): SetupOutput {
  const tokens = tokenize(normalize(text));
  const P = PROMPTS[state.lang];
  const again = (s: SetupState = state): SetupOutput => ({
    state: s,
    say: setupPrompt(s),
    retry: true,
  });
  const go = (s: SetupState, prefix = ""): SetupOutput => ({
    state: s,
    say: `${prefix}${setupPrompt(s)}`,
  });

  if (!tokens.length) return again();

  switch (state.step) {
    case "owner": {
      // second turn: we have the name, this reply is the shop (or "skip")
      if (state.ownerName) {
        const skip = tokens.every((t) => SKIP_WORDS.has(t) || DONE_WORDS.has(t) || t === ",");
        const shopName = skip ? "" : parseOwner(`x, ${text}`).shopName;
        if (!skip && !shopName) return again();
        return go({ ...state, shopName, step: "workers" });
      }
      const { ownerName, shopName } = parseOwner(text);
      if (!ownerName) return again();
      // only a name so far (they paused, or the mic cut them off): ask for the shop next
      return go({ ...state, ownerName, shopName, step: shopName ? "workers" : "owner" });
    }

    case "workers": {
      const saidDone = tokens.every((t) => DONE_WORDS.has(t) || t === ",");
      if (saidDone) {
        if (!state.workers.length) return again();
        return go({ ...state, step: "dues" });
      }
      const drafts = parseWorkerList(text, `w${state.workers.length}-`);
      if (!drafts.length) return again();
      const workers = mergeDrafts(state.workers, drafts);
      const next: SetupState = { ...state, workers };
      const low = drafts.find(
        (d) =>
          d.payType === "daily" && d.ratePaise !== null && d.ratePaise < DELHI_MIN_DAILY_WAGE_PAISE,
      );
      const note = low ? `${P.belowMinWage(formatINR(DELHI_MIN_DAILY_WAGE_PAISE))} ` : "";
      if (workers.some((w) => w.ratePaise === null))
        return go({ ...next, step: "worker_gaps" }, note);
      return go(next, note);
    }

    case "worker_gaps": {
      const gap = state.workers.find((w) => w.ratePaise === null);
      if (!gap) return go({ ...state, step: "workers" });
      const n = findNumbers(tokens)[0];
      if (!n) return again();
      const monthly = has(tokens, "monthly");
      const daily = has(tokens, "daily");
      const payType: PayType = monthly
        ? "monthly"
        : daily
          ? "daily"
          : n.value >= 3000
            ? "monthly"
            : "daily";
      const workers = state.workers.map((w) =>
        w.key === gap.key
          ? { ...w, ratePaise: rupees(n.value), payType, payTypeGuessed: !monthly && !daily }
          : w,
      );
      const stillGap = workers.some((w) => w.ratePaise === null);
      return go({ ...state, workers, step: stillGap ? "worker_gaps" : "workers" });
    }

    case "dues": {
      const none = tokens.every(
        (t) => DONE_WORDS.has(t) || ["kisi", "ka", "किसी", "का", "nhi"].includes(t),
      );
      if (none) return go({ ...state, step: "rules" });
      const res = interpret(text, {
        workers: state.workers.map((w) => ({ id: w.key, name: w.name })),
        today,
        defaultMoneyType: "opening_balance",
      });
      const dues = res.entries
        .filter(
          (e) =>
            e.workerId &&
            e.amountPaise !== null &&
            (e.type === "opening_balance" || e.type === "advance"),
        )
        .map((e) => ({ workerKey: e.workerId as string, amountPaise: e.amountPaise as Paise }));
      if (!dues.length) return again();
      const merged = [
        ...state.dues.filter((d) => !dues.some((x) => x.workerKey === d.workerKey)),
        ...dues,
      ];
      return go({ ...state, dues: merged, step: "rules" });
    }

    case "rules": {
      let rules = state.rules;
      const d = findDate(tokens, today);
      if (
        d &&
        /day|var|war|वार|डे|ravi|itvaar|somvar|mangal|budh|guru|shukra|shani/.test(d.source)
      ) {
        rules = { ...rules, weeklyOff: new Date(`${d.date}T00:00:00Z`).getUTCDay() };
      }
      if (tokens.some((t) => ["koi", "कोई"].includes(t)) && has(tokens, "absent"))
        rules = { ...rules, weeklyOff: null };
      return go({ ...state, rules, step: "review" });
    }

    case "review": {
      if (has(tokens, "yes") && !has(tokens, "no") && !findNumbers(tokens).length) {
        return go({ ...state, step: "done" });
      }
      // "Mohan 550 hai" / "nahi, Sunita 13 hazaar mahina"
      const edits = parseWorkerList(text, "edit-");
      if (!edits.length) return again();
      return go({ ...state, workers: mergeDrafts(state.workers, edits) });
    }

    case "done":
      return go(state);
  }
}

/** Same name again updates that worker; new names are added. */
function mergeDrafts(
  existing: readonly WorkerDraft[],
  incoming: readonly WorkerDraft[],
): WorkerDraft[] {
  const out = [...existing];
  const index = buildWorkerIndex(existing.map((w) => ({ id: w.key, name: w.name })));
  for (const d of incoming) {
    const hit = findWorkerMentions(tokenize(normalize(d.name)), index).find(
      (m) => m.candidates.length === 1 && m.score === 1,
    );
    const sameKey = hit?.candidates[0];
    const at = sameKey
      ? out.findIndex((w) => w.key === sameKey)
      : out.findIndex((w) => phoneticKey(w.name) === phoneticKey(d.name));
    if (at >= 0) {
      const w = out[at] as WorkerDraft;
      out[at] = {
        ...w,
        payType: d.ratePaise !== null || d.payType ? (d.payType ?? w.payType) : w.payType,
        ratePaise: d.ratePaise ?? w.ratePaise,
        payTypeGuessed: d.ratePaise !== null ? d.payTypeGuessed : w.payTypeGuessed,
      };
    } else {
      out.push(d);
    }
  }
  return out;
}
