import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { DraftEntry, Interpretation, Question } from "@hk/domain";
import { z } from "zod";
import type { LlmInterpreter, LlmWorker } from "./port";

const LlmEntry = z.object({
  worker_id: z
    .string()
    .nullable()
    .describe("id from the worker list, or null if the name is not on the list"),
  worker_text: z.string().describe("the name exactly as spoken"),
  type: z
    .enum(["present", "absent", "half_day", "extra_day", "advance", "wage_paid"])
    .nullable()
    .describe(
      "null only when money was given and it is unclear whether it was an advance or wages",
    ),
  date: z.string().describe("YYYY-MM-DD; never after today"),
  amount_rupees: z.number().nullable().describe("rupees for advance/wage_paid, null otherwise"),
});

const LlmOutput = z.object({
  intent: z.enum(["entries", "query", "unknown"]),
  entries: z.array(LlmEntry),
  query_worker_ids: z.array(z.string()),
});

const SYSTEM = `You turn one sentence spoken by a small shop owner in India (Hindi, Hinglish or English, possibly in Devanagari, possibly mis-transcribed by speech recognition) into ledger entries about their workers.
Types: present (came to work), absent (chhutti / nahi aaya), half_day (aadha din), extra_day (overtime, or came on the weekly off), advance (advance / udhaar / kharcha / peshgi money given ahead of wages), wage_paid (tankhwah / salary / majduri / hisaab paid).
Rules: map names to worker ids by sound, tolerating spelling noise; "kal" means yesterday, "parson" the day before; weekdays mean the latest such day on or before today; "baaki sab" means every listed worker not named elsewhere; never invent amounts; never do arithmetic beyond reading a spoken number ("dedh hazaar" = 1500, "saadhe paanch sau" = 550). If the sentence asks how much a worker has earned, intent is "query". If nothing is about workers, intent is "unknown" with no entries.`;

export class AnthropicInterpreter implements LlmInterpreter {
  readonly name = "anthropic";
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string,
    private readonly timeoutMs = 6000,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 0, timeout: timeoutMs });
  }

  async interpret(input: {
    text: string;
    workers: LlmWorker[];
    today: string;
  }): Promise<Interpretation | null> {
    try {
      const response = await this.client.messages.parse({
        model: this.model,
        max_tokens: 2000,
        system: SYSTEM,
        output_config: { effort: "low", format: zodOutputFormat(LlmOutput) },
        messages: [
          {
            role: "user",
            content: `Today: ${input.today}\nWorkers: ${JSON.stringify(input.workers)}\nSentence: ${input.text}`,
          },
        ],
      });
      if (response.stop_reason === "refusal" || !response.parsed_output) return null;
      return toInterpretation(response.parsed_output, input.workers, input.today);
    } catch (err) {
      if (err instanceof Anthropic.APIError) return null;
      if (err instanceof Error) return null;
      throw err;
    }
  }
}

/** Validate the model's answer against what we know; anything invalid is dropped or turned into a question. */
export function toInterpretation(
  out: z.infer<typeof LlmOutput>,
  workers: LlmWorker[],
  today: string,
): Interpretation {
  const ids = new Set(workers.map((w) => w.id));
  const entries: DraftEntry[] = [];
  const questions: Question[] = [];
  out.entries.forEach((e, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || e.date > today) return;
    const workerId = e.worker_id && ids.has(e.worker_id) ? e.worker_id : null;
    const isMoney = e.type === null || e.type === "advance" || e.type === "wage_paid";
    const amountPaise =
      isMoney && e.amount_rupees && e.amount_rupees > 0 ? Math.round(e.amount_rupees * 100) : null;
    const key = `l${i}`;
    entries.push({
      key,
      workerId,
      workerText: e.worker_text,
      candidates: workerId ? [workerId] : [],
      type: e.type,
      date: e.date,
      amountPaise,
      // model output is never fully trusted: shown amber in the UI
      confidence: {
        worker: workerId ? 0.8 : 0.5,
        type: e.type ? 0.8 : 0.4,
        amount: isMoney ? (amountPaise ? 0.8 : 0.3) : 1,
      },
    });
    if (!workerId) questions.push({ kind: "unknown_worker", entryKey: key, options: [] });
    if (e.type === null)
      questions.push({ kind: "money_type", entryKey: key, options: ["advance", "wage_paid"] });
    if (isMoney && amountPaise === null)
      questions.push({ kind: "missing_amount", entryKey: key, options: [] });
  });
  return {
    intent: out.intent === "entries" && !entries.length ? "unknown" : out.intent,
    entries,
    questions,
    queryWorkerIds: out.query_worker_ids.filter((id) => ids.has(id)),
    score: entries.length || out.intent === "query" ? 0.8 : 0,
    unparsed: [],
    interpreter: "llm",
  };
}
