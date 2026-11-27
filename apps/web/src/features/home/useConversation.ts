import {
  type DraftEntry,
  formatINR,
  handleReply,
  type Interpretation,
  type InterpretContext,
  type PendingTurn,
  PROMPTS,
  parseWorkerList,
  questionText,
  readBack,
  resolveNewWorker,
  startTurn,
} from "@hk/domain";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { InterpretResponse, SaveEntry, SummaryWorker, Warning } from "../../api/types";
import type { Lang } from "../../i18n";
import { useVoice } from "../../voice/VoiceProvider";

export interface Conversation {
  turn: PendingTurn | undefined;
  warnings: Warning[];
  interpreter: Interpretation["interpreter"] | undefined;
  /** statement answers to "kitna bana?" */
  answers: InterpretResponse["answers"];
  /** the line currently shown/spoken to the owner */
  line: string;
  busy: boolean;
  toast: string | undefined;
  clearToast(): void;
  /** waiting for the pay of a worker the owner just agreed to add */
  addingWorker: string | undefined;
  heard(alternates: string[], source: "voice" | "text"): Promise<void>;
  confirm(): Promise<void>;
  discard(): void;
  closeAnswers(): void;
  patchEntry(key: string, patch: Partial<DraftEntry>): void;
  removeEntry(key: string): void;
  /** tap answer to the open question (same path as saying it) */
  answer(text: string): Promise<void>;
}

const isMoney = (t: DraftEntry["type"]) =>
  t === null || t === "advance" || t === "wage_paid" || t === "opening_balance";

export function savable(turn: PendingTurn): SaveEntry[] | undefined {
  if (turn.questions.length) return undefined;
  const out: SaveEntry[] = [];
  for (const e of turn.entries) {
    if (!e.workerId || !e.type) return undefined;
    if (isMoney(e.type) && !e.amountPaise) return undefined;
    out.push({
      workerId: e.workerId,
      type: e.type,
      date: e.date,
      amountPaise: e.amountPaise,
      label: e.label ?? null,
    });
  }
  return out.length ? out : undefined;
}

/**
 * The owner ↔ app conversation on the Home screen. The first sentence is interpreted by the
 * server (rules, then optional AI); everything said while confirming is handled on the device
 * by the same domain code, so replies feel instant.
 */
export function useConversation(workers: SummaryWorker[], today: string, lang: Lang): Conversation {
  const { say } = useVoice();
  const qc = useQueryClient();
  const P = PROMPTS[lang];
  const [turn, setTurn] = useState<PendingTurn>();
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [interpreter, setInterpreter] = useState<Interpretation["interpreter"]>();
  const [answers, setAnswers] = useState<InterpretResponse["answers"]>([]);
  const [line, setLine] = useState<string>(P.homePrompt);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string>();
  const [addingWorker, setAddingWorker] = useState<string>();
  const meta = useRef<{
    utteranceId: string | null;
    transcript: string;
    source: "voice" | "text";
    edited: boolean;
  }>({
    utteranceId: null,
    transcript: "",
    source: "voice",
    edited: false,
  });

  const ctx: InterpretContext = useMemo(
    () => ({
      workers: workers.map((w) => ({
        id: w.id,
        name: w.name,
        nicknames: w.nicknames,
        weeklyOff: w.weeklyOff,
      })),
      today,
    }),
    [workers, today],
  );
  const nameOf = useCallback(
    (id: string) => workers.find((w) => w.id === id)?.name ?? id,
    [workers],
  );

  const speak = useCallback(
    (text: string) => {
      setLine(text);
      void say(text, lang);
    },
    [say, lang],
  );

  const nextLine = useCallback(
    (t: PendingTurn) => {
      const q = t.questions[0];
      return q
        ? questionText(q, t.entries, nameOf, lang)
        : readBack(t.entries, nameOf, today, lang);
    },
    [nameOf, lang, today],
  );

  const reset = useCallback(() => {
    setTurn(undefined);
    setWarnings([]);
    setInterpreter(undefined);
    setAddingWorker(undefined);
    meta.current = { utteranceId: null, transcript: "", source: "voice", edited: false };
  }, []);

  const save = useCallback(
    async (t: PendingTurn) => {
      const entries = savable(t);
      if (!entries) {
        speak(nextLine(t));
        return;
      }
      setBusy(true);
      try {
        await api.saveEntries({
          utteranceId: meta.current.utteranceId,
          transcript: meta.current.transcript,
          source: interpreter === "llm" ? "llm" : meta.current.source,
          edited: meta.current.edited,
          entries,
        });
        reset();
        setToast(P.saved(entries.length));
        speak(P.saved(entries.length));
        await qc.invalidateQueries();
      } catch (err) {
        speak(
          err instanceof ApiError && err.status === 0
            ? P.notUnderstood
            : `${(err as Error).message}`,
        );
      } finally {
        setBusy(false);
      }
    },
    [P, interpreter, nextLine, qc, reset, speak],
  );

  const handleTurnReply = useCallback(
    async (current: PendingTurn, text: string) => {
      const r = handleReply(current, text, ctx);
      switch (r.kind) {
        case "save":
          return save(r.turn);
        case "updated":
          meta.current.edited = true;
          setTurn(r.turn);
          return speak(nextLine(r.turn));
        case "add_worker":
          setTurn(r.turn);
          setAddingWorker(r.name);
          return speak(P.askRate(r.name));
        case "what_wrong":
          return speak(P.whatWrong);
        case "repeat":
          return speak(nextLine(r.turn));
        case "discard":
          if (meta.current.utteranceId)
            void api.discardUtterance(meta.current.utteranceId).catch(() => {});
          reset();
          return speak(P.discarded);
        case "not_understood":
          return speak(`${P.notUnderstood.split("।")[0]}। ${nextLine(r.turn)}`);
      }
    },
    [ctx, save, speak, nextLine, P, reset],
  );

  const addWorkerFromReply = useCallback(
    async (name: string, text: string, current: PendingTurn) => {
      const [draft] = parseWorkerList(`${name} ${text}`);
      if (!draft?.ratePaise || !draft.payType) {
        speak(P.askRate(name));
        return;
      }
      setBusy(true);
      try {
        const { worker } = await api.createWorker({
          name: draft.name,
          payType: draft.payType,
          ratePaise: draft.ratePaise,
        });
        await qc.invalidateQueries();
        setAddingWorker(undefined);
        const next = resolveNewWorker(current, name, worker.id);
        meta.current.edited = true;
        setTurn(next);
        speak(
          next.questions[0]
            ? questionText(
                next.questions[0],
                next.entries,
                (id) => (id === worker.id ? worker.name : nameOf(id)),
                lang,
              )
            : readBack(
                next.entries,
                (id) => (id === worker.id ? worker.name : nameOf(id)),
                today,
                lang,
              ),
        );
      } finally {
        setBusy(false);
      }
    },
    [P, qc, speak, nameOf, lang, today],
  );

  const heard = useCallback(
    async (alternates: string[], source: "voice" | "text") => {
      const text = alternates[0] ?? "";
      if (turn && addingWorker) return addWorkerFromReply(addingWorker, text, turn);
      if (turn) return handleTurnReply(turn, text);

      setBusy(true);
      setAnswers([]);
      try {
        const res = await api.interpret(text, alternates.slice(1));
        meta.current = { utteranceId: res.utteranceId, transcript: text, source, edited: false };
        const i = res.interpretation;
        if (i.intent === "query") {
          setAnswers(res.answers);
          const first = res.answers[0];
          if (!first) speak(P.notUnderstood);
          else if (res.answers.length === 1) speak(first.explanation.speech);
          else
            speak(
              res.answers
                .map((a) => `${nameOf(a.workerId)} ${formatINR(a.statement.netPaise)}`)
                .join(", "),
            );
          return;
        }
        if (i.intent !== "entries" || !i.entries.length) {
          speak(P.notUnderstood);
          return;
        }
        const t = startTurn(i);
        setTurn(t);
        setWarnings(res.warnings);
        setInterpreter(i.interpreter);
        speak(nextLine(t));
      } catch (err) {
        speak(
          err instanceof ApiError && err.status === 0
            ? lang === "hi"
              ? "सर्वर से बात नहीं हो पा रही।"
              : "Can't reach the server."
            : P.notUnderstood,
        );
      } finally {
        setBusy(false);
      }
    },
    [turn, addingWorker, addWorkerFromReply, handleTurnReply, speak, nextLine, nameOf, P, lang],
  );

  const patchEntry = useCallback((key: string, patch: Partial<DraftEntry>) => {
    meta.current.edited = true;
    setTurn((t) => {
      if (!t) return t;
      const entries = t.entries.map((e) =>
        e.key === key ? { ...e, ...patch, confidence: { worker: 1, type: 1, amount: 1 } } : e,
      );
      const questions = t.questions.filter((q) => {
        if (q.entryKey !== key) return true;
        const e = entries.find((x) => x.key === key) as DraftEntry;
        if (q.kind === "money_type") return e.type === null;
        if (q.kind === "missing_amount" || q.kind === "amount_choice")
          return !("amountPaise" in patch);
        if (q.kind === "which_worker" || q.kind === "unknown_worker") return e.workerId === null;
        return true;
      });
      return { entries, questions };
    });
  }, []);

  const removeEntry = useCallback((key: string) => {
    meta.current.edited = true;
    setTurn((t) => {
      if (!t) return t;
      const entries = t.entries.filter((e) => e.key !== key);
      return entries.length
        ? { entries, questions: t.questions.filter((q) => q.entryKey !== key) }
        : undefined;
    });
  }, []);

  return {
    turn,
    warnings,
    interpreter,
    answers,
    line,
    busy,
    toast,
    clearToast: useCallback(() => setToast(undefined), []),
    addingWorker,
    heard,
    confirm: useCallback(async () => {
      if (turn) await save(turn);
    }, [turn, save]),
    discard: useCallback(() => {
      if (meta.current.utteranceId)
        void api.discardUtterance(meta.current.utteranceId).catch(() => {});
      reset();
      speak(P.discarded);
    }, [reset, speak, P]),
    closeAnswers: useCallback(() => setAnswers([]), []),
    patchEntry,
    removeEntry,
    answer: useCallback(async (text: string) => heard([text], "text"), [heard]),
  };
}
