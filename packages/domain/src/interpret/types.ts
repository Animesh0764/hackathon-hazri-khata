import type { ISODate } from "../dates/resolve";
import type { AttendanceType, MoneyType, PayType } from "../ledger/types";
import type { Paise } from "../money";

export type DraftType = AttendanceType | MoneyType;

/** One thing the owner said, before it is confirmed. */
export interface DraftEntry {
  /** stable within one conversation turn */
  key: string;
  /** resolved worker, or null while we still need to ask */
  workerId: string | null;
  /** the words used for the worker ("bada raju", "सोनू") */
  workerText: string;
  /** when more than one worker fits */
  candidates: string[];
  /** null when we could not tell advance from salary */
  type: DraftType | null;
  date: ISODate;
  /** the spoken date words, if any ("kal") */
  dateText?: string | undefined;
  amountPaise: Paise | null;
  /** owner's own word for the money ("kharcha", "udhaar") */
  label?: string | undefined;
  confidence: { worker: number; type: number; amount: number };
}

export type QuestionKind =
  | "which_worker"
  | "unknown_worker"
  | "money_type"
  | "missing_amount"
  | "amount_choice"
  | "future_date";

export interface Question {
  kind: QuestionKind;
  entryKey: string;
  /** worker ids for which_worker, amounts in paise for amount_choice */
  options: string[];
}

export interface Interpretation {
  intent: "entries" | "query" | "unknown";
  entries: DraftEntry[];
  questions: Question[];
  /** for intent "query": the workers asked about (empty = everyone) */
  queryWorkerIds: string[];
  /** 0..1, how much of the sentence we understood and how sure we are */
  score: number;
  /** meaningful words we could not use */
  unparsed: string[];
  interpreter: "rules" | "llm";
}

export interface WorkerDraft {
  key: string;
  name: string;
  payType: PayType | null;
  ratePaise: Paise | null;
  /** true when pay type was guessed from the amount, not said */
  payTypeGuessed: boolean;
}
