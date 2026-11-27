import type { ISODate } from "../dates/resolve";
import type { Paise } from "../money";

export type PayType = "daily" | "monthly";

/** One attendance mark per worker per date; the latest one wins. */
export const ATTENDANCE_TYPES = ["present", "absent", "half_day", "extra_day"] as const;
export type AttendanceType = (typeof ATTENDANCE_TYPES)[number];

/** Money that changes what the worker is owed. */
export const MONEY_TYPES = ["advance", "wage_paid", "opening_balance"] as const;
export type MoneyType = (typeof MONEY_TYPES)[number];

export type EntryType = AttendanceType | MoneyType | "void";

export function isAttendance(t: EntryType): t is AttendanceType {
  return (ATTENDANCE_TYPES as readonly string[]).includes(t);
}

export function isMoney(t: EntryType): t is MoneyType {
  return (MONEY_TYPES as readonly string[]).includes(t);
}

export type EntrySource = "voice" | "text" | "tap" | "seed" | "llm";

/**
 * Ledger rows are append-only. A correction is a new row whose `supersedesId`
 * points at the row it replaces; a "void" row removes its target.
 */
export interface LedgerEntry {
  id: string;
  workerId: string;
  type: EntryType;
  date: ISODate;
  amountPaise?: Paise | undefined;
  /** e.g. "kharcha", "udhaar" — the word the owner used */
  label?: string | undefined;
  supersedesId?: string | undefined;
  source: EntrySource;
  transcript?: string | undefined;
  /** ISO datetime; orders entries made for the same date */
  createdAt: string;
}

export interface Rate {
  payType: PayType;
  amountPaise: Paise;
  effectiveFrom: ISODate;
}

export interface PayrollWorker {
  id: string;
  joinedOn: ISODate;
  leftOn?: ISODate | undefined;
  /** 0 = Sunday … 6 = Saturday, null = no fixed day off */
  weeklyOff: number | null;
  rates: readonly Rate[];
}

export interface PayrollRules {
  /** Day value of a monthly salary: salary / 30, or salary / days in that month. */
  monthDivisor: "30" | "days_in_month";
  /** Max share of gross wages recovered as advances in one month (Code on Wages: 50). null = no cap. */
  deductionCapPct: number | null;
}

export const DEFAULT_RULES: PayrollRules = { monthDivisor: "30", deductionCapPct: 50 };
