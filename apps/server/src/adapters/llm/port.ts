import type { Interpretation } from "@hk/domain";

export interface LlmWorker {
  id: string;
  name: string;
  nicknames: string[];
}

export interface LlmInterpreter {
  readonly name: string;
  /** Returns null when the model could not help (error, refusal, timeout). Never throws. */
  interpret(input: {
    text: string;
    workers: LlmWorker[];
    today: string;
  }): Promise<Interpretation | null>;
}
