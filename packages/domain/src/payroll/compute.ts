import { addDays, daysInMonth, type ISODate, monthOf, weekday } from "../dates/resolve";
import { effectiveEntries } from "../ledger/project";
import {
  type AttendanceType,
  DEFAULT_RULES,
  isAttendance,
  type LedgerEntry,
  type PayrollRules,
  type PayrollWorker,
  type PayType,
  type Rate,
} from "../ledger/types";
import type { Paise } from "../money";

export interface DayCounts {
  present: number;
  absent: number;
  halfDay: number;
  extraDay: number;
  /** days with no mark (monthly workers are paid for these; daily workers are not) */
  unmarked: number;
  weeklyOff: number;
}

export interface MonthStatement {
  workerId: string;
  month: string; // "2026-11"
  /** last day counted: month end, or `asOf` when the month is still running */
  asOf: ISODate;
  payType: PayType;
  /** rate in force on `asOf` */
  ratePaise: Paise;
  days: DayCounts;
  /** monthly workers: prorated salary before attendance adjustments */
  basePaise: Paise;
  /** money removed for absences and half days (monthly workers) */
  absenceDeductionPaise: Paise;
  /** money added for extra days */
  extraPaise: Paise;
  grossPaise: Paise;
  /** advances still owed from earlier months (incl. opening balance) */
  carryInPaise: Paise;
  advancesThisMonthPaise: Paise;
  /** advances recovered from this month's wages */
  recoveredPaise: Paise;
  /** true when the deduction cap stopped a full recovery */
  capApplied: boolean;
  capPct: number | null;
  /** advances still owed after this month */
  carryOutPaise: Paise;
  /** wages already handed over this month */
  wagePaidPaise: Paise;
  /** still to pay the worker (never negative; overpayment moves into carryOut) */
  netPaise: Paise;
}

/** The rate in force on a date (latest effectiveFrom ≤ date), or undefined before the first rate. */
export function rateOn(rates: readonly Rate[], date: ISODate): Rate | undefined {
  let best: Rate | undefined;
  for (const r of rates) {
    if (r.effectiveFrom <= date && (!best || r.effectiveFrom >= best.effectiveFrom)) best = r;
  }
  return best;
}

function monthBounds(month: string): { start: ISODate; end: ISODate; days: number } {
  const [y, m] = month.split("-").map(Number);
  const days = daysInMonth(y ?? 1970, m ?? 1);
  return { start: `${month}-01`, end: `${month}-${String(days).padStart(2, "0")}`, days };
}

function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const yy = y ?? 1970;
  const mm = m ?? 1;
  return mm === 12 ? `${yy + 1}-01` : `${yy}-${String(mm + 1).padStart(2, "0")}`;
}

const round = (x: number): Paise => Math.round(x);

interface MonthWages {
  payType: PayType;
  ratePaise: Paise;
  days: DayCounts;
  basePaise: Paise;
  absenceDeductionPaise: Paise;
  extraPaise: Paise;
  grossPaise: Paise;
}

/** Gross wages for one worker for the days [start, end] of a month. Pure arithmetic, no advances. */
function monthWages(
  worker: PayrollWorker,
  month: string,
  end: ISODate,
  attendance: ReadonlyMap<ISODate, AttendanceType>,
  rules: PayrollRules,
): MonthWages {
  const bounds = monthBounds(month);
  const days: DayCounts = {
    present: 0,
    absent: 0,
    halfDay: 0,
    extraDay: 0,
    unmarked: 0,
    weeklyOff: 0,
  };
  let base = 0;
  let absenceDeduction = 0;
  let extra = 0;
  let dailyPay = 0;
  const finalRate = rateOn(worker.rates, end);

  for (let d = bounds.start; d <= end; d = addDays(d, 1)) {
    if (d < worker.joinedOn) continue;
    if (worker.leftOn && d > worker.leftOn) continue;
    const rate = rateOn(worker.rates, d);
    if (!rate) continue;
    const isOff = worker.weeklyOff !== null && weekday(d) === worker.weeklyOff;
    const mark = attendance.get(d);

    if (rate.payType === "daily") {
      const r = rate.amountPaise;
      if (mark === "present" || mark === "extra_day") {
        days[mark === "present" ? "present" : "extraDay"]++;
        dailyPay += r;
      } else if (mark === "half_day") {
        days.halfDay++;
        dailyPay += r / 2;
      } else if (mark === "absent") {
        days.absent++;
      } else if (isOff) {
        days.weeklyOff++;
      } else {
        days.unmarked++;
      }
      continue;
    }

    // Monthly: salary accrues every calendar day (weekly offs are paid);
    // absences cost one day's value, extra days add one.
    const perDay =
      rules.monthDivisor === "30" ? rate.amountPaise / 30 : rate.amountPaise / bounds.days;
    base += rate.amountPaise / bounds.days;
    if (mark === "absent") {
      days.absent++;
      absenceDeduction += perDay;
    } else if (mark === "half_day") {
      days.halfDay++;
      absenceDeduction += perDay / 2;
    } else if (mark === "extra_day" || (mark === "present" && isOff)) {
      days.extraDay++;
      extra += perDay;
    } else if (mark === "present") {
      days.present++;
    } else if (isOff) {
      days.weeklyOff++;
    } else {
      days.unmarked++;
    }
  }

  const payType = finalRate?.payType ?? "daily";
  const basePaise = round(base);
  const absenceDeductionPaise = round(absenceDeduction);
  const extraPaise = payType === "daily" ? 0 : round(extra);
  const grossPaise =
    payType === "daily"
      ? round(dailyPay)
      : Math.max(0, basePaise - absenceDeductionPaise + extraPaise);
  return {
    payType,
    ratePaise: finalRate?.amountPaise ?? 0,
    days,
    basePaise,
    absenceDeductionPaise,
    extraPaise,
    grossPaise,
  };
}

/**
 * Statement for one worker and month, as of a date. Earlier months are replayed so that
 * advances carried forward (because of the deduction cap or overpayment) are exact.
 */
export function computeStatement(
  worker: PayrollWorker,
  allEntries: readonly LedgerEntry[],
  month: string,
  asOf: ISODate,
  rules: PayrollRules = DEFAULT_RULES,
): MonthStatement {
  const entries = effectiveEntries(allEntries).filter((e) => e.workerId === worker.id);
  const firstMonth =
    [monthOf(worker.joinedOn), ...entries.map((e) => monthOf(e.date))].sort()[0] ?? month;

  let carry = 0;
  let statement: MonthStatement | undefined;
  for (let m = firstMonth < month ? firstMonth : month; m <= month; m = nextMonth(m)) {
    const bounds = monthBounds(m);
    const end = m === month && asOf < bounds.end ? asOf : bounds.end;

    const inMonth = entries.filter((e) => e.date >= bounds.start && e.date <= end);
    const attendance = new Map<ISODate, AttendanceType>();
    for (const e of inMonth) if (isAttendance(e.type)) attendance.set(e.date, e.type);

    const wages = monthWages(worker, m, end, attendance, rules);
    const sum = (t: LedgerEntry["type"]) =>
      inMonth.filter((e) => e.type === t).reduce((s, e) => s + (e.amountPaise ?? 0), 0);
    const advances = sum("advance") + sum("opening_balance");
    const wagePaid = sum("wage_paid");

    const owed = carry + advances;
    const available = Math.max(0, wages.grossPaise - wagePaid);
    const cap =
      rules.deductionCapPct === null
        ? Number.POSITIVE_INFINITY
        : round((wages.grossPaise * rules.deductionCapPct) / 100);
    const recovered = Math.min(owed, cap, available);
    const capApplied = recovered < owed && cap < available && recovered === cap;
    let net = wages.grossPaise - wagePaid - recovered;
    let carryOut = owed - recovered;
    if (net < 0) {
      // Paid more than earned: the extra becomes an advance owed next month.
      carryOut += -net;
      net = 0;
    }

    statement = {
      workerId: worker.id,
      month: m,
      asOf: end,
      payType: wages.payType,
      ratePaise: wages.ratePaise,
      days: wages.days,
      basePaise: wages.basePaise,
      absenceDeductionPaise: wages.absenceDeductionPaise,
      extraPaise: wages.extraPaise,
      grossPaise: wages.grossPaise,
      carryInPaise: carry,
      advancesThisMonthPaise: advances,
      recoveredPaise: recovered,
      capApplied,
      capPct: rules.deductionCapPct,
      carryOutPaise: carryOut,
      wagePaidPaise: wagePaid,
      netPaise: net,
    };
    carry = carryOut;
  }
  // statement is always set: the loop runs at least once for `month` itself.
  return statement as MonthStatement;
}

/** Convenience for "is mahine": the month containing `today`, counted up to today. */
export function currentStatement(
  worker: PayrollWorker,
  entries: readonly LedgerEntry[],
  today: ISODate,
  rules: PayrollRules = DEFAULT_RULES,
): MonthStatement {
  return computeStatement(worker, entries, monthOf(today), today, rules);
}

export { monthBounds, nextMonth };
