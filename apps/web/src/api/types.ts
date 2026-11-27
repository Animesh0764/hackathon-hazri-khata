import type {
  EntryWithHistory,
  Interpretation,
  LedgerEntry,
  MonthStatement,
  PayType,
  Rate,
  StatementExplanation,
} from "@hk/domain";

export interface Business {
  id: string;
  ownerName: string;
  shopName: string;
  language: "hi" | "en";
  weeklyOff: number | null;
  deductionCapPct: number | null;
  monthDivisor: "30" | "days_in_month";
}

export interface Worker {
  id: string;
  name: string;
  nicknames: string[];
  weeklyOff: number | null;
  shareToken: string;
  active: boolean;
  joinedOn: string;
  rates: Rate[];
  currentRate: Rate | null;
}

export interface SummaryWorker {
  id: string;
  name: string;
  nicknames: string[];
  weeklyOff: number | null;
  shareToken: string;
  currentRate: Rate | null;
  todayMark: LedgerEntry["type"] | null;
  netPaise: number;
  grossPaise: number;
}

export interface Summary {
  today: string;
  business: Business | null;
  workers: SummaryWorker[];
}

export interface Capabilities {
  stt: { server: boolean; provider: string | null };
  tts: { server: boolean; provider: string | null };
  llm: boolean;
  llmModel: string | null;
  demoMode: boolean;
}

export interface Warning {
  entryKey: string;
  kind: "attendance_exists" | "duplicate_money";
  previousType?: string;
}

export interface StatementResult {
  statement: MonthStatement;
  explanation: StatementExplanation;
  entries: EntryWithHistory[];
}

export interface InterpretResponse {
  utteranceId: string | null;
  interpretation: Interpretation;
  warnings: Warning[];
  answers: (StatementResult & { workerId: string })[];
  today: string;
}

export interface SetupPayload {
  today: string;
  ownerName: string;
  shopName: string;
  language: "hi" | "en";
  weeklyOff: number | null;
  deductionCapPct: number | null;
  workers: {
    name: string;
    nicknames?: string[];
    payType: PayType;
    ratePaise: number;
    openingBalancePaise?: number;
  }[];
}

export interface SaveEntry {
  workerId: string;
  type: Exclude<LedgerEntry["type"], "void">;
  date: string;
  amountPaise?: number | null;
  label?: string | null;
}

export interface PublicStatement extends StatementResult {
  worker: { name: string; language: "hi" | "en" };
  shop: string;
}
