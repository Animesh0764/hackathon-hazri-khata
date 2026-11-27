import { type Interpretation, type InterpretWorker, interpret, pickBest } from "@hk/domain";
import type { LlmInterpreter } from "../adapters/llm/port";
import type { WorkerView } from "../repos/store";

/** Below this the rule parser asks the LLM (when one is configured) for a second reading. */
export const LLM_THRESHOLD = 0.75;

export function toInterpretWorkers(workers: WorkerView[]): InterpretWorker[] {
  return workers.map((w) => ({
    id: w.id,
    name: w.name,
    nicknames: w.nicknames,
    weeklyOff: w.weeklyOff,
    active: w.active,
  }));
}

export async function interpretUtterance(
  input: { transcript: string; alternates: string[] },
  workers: WorkerView[],
  today: string,
  llm: LlmInterpreter | undefined,
): Promise<Interpretation> {
  const ctx = { workers: toInterpretWorkers(workers), today };
  const texts = [input.transcript, ...input.alternates.filter((a) => a !== input.transcript)];
  const rules = texts.length > 1 ? pickBest(texts, ctx) : interpret(input.transcript, ctx);
  if (rules.score >= LLM_THRESHOLD || !llm || !input.transcript.trim()) return rules;

  const ai = await llm.interpret({
    text: input.transcript,
    workers: workers.map((w) => ({ id: w.id, name: w.name, nicknames: w.nicknames })),
    today,
  });
  if (!ai) return rules;
  // Keep whichever understood more; the rules reading wins ties (it is deterministic).
  return ai.entries.length > rules.entries.length ||
    (rules.intent === "unknown" && ai.intent !== "unknown")
    ? ai
    : rules;
}
