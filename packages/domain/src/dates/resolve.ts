/**
 * Dates are ISO calendar strings ("2026-11-28"), never Date objects, so they are
 * timezone-free and compare as strings. `today` is always passed in (no hidden clock).
 */
export type ISODate = string;

export interface DateSpan {
  date: ISODate;
  start: number;
  end: number;
  /** the words that produced it, for read-back ("kal") */
  source: string;
}

export function parseISO(d: ISODate): { y: number; m: number; day: number } {
  const [y, m, day] = d.split("-").map(Number);
  return { y: y ?? 1970, m: m ?? 1, day: day ?? 1 };
}

export function toISO(y: number, m: number, day: number): ISODate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function toUTC(d: ISODate): Date {
  const { y, m, day } = parseISO(d);
  return new Date(Date.UTC(y, m - 1, day));
}

function fromUTC(dt: Date): ISODate {
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(d: ISODate, n: number): ISODate {
  const dt = toUTC(d);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUTC(dt);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d: ISODate): number {
  return toUTC(d).getUTCDay();
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** "2026-11" for a date */
export function monthOf(d: ISODate): string {
  return d.slice(0, 7);
}

/** Every date of a "YYYY-MM" month. */
export function datesInMonth(month: string): ISODate[] {
  const [y, m] = month.split("-").map(Number);
  const n = daysInMonth(y ?? 1970, m ?? 1);
  return Array.from({ length: n }, (_, i) => toISO(y ?? 1970, m ?? 1, i + 1));
}

const RELATIVE: Record<string, number> = {
  aaj: 0,
  aj: 0,
  today: 0,
  आज: 0,
  kal: -1,
  kl: -1,
  yesterday: -1,
  कल: -1,
  parson: -2,
  parso: -2,
  parsun: -2,
  परसों: -2,
  परसो: -2,
};

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  ravivar: 0,
  itvaar: 0,
  itwar: 0,
  itwaar: 0,
  रविवार: 0,
  इतवार: 0,
  संडे: 0,
  monday: 1,
  somvar: 1,
  somwar: 1,
  सोमवार: 1,
  मंडे: 1,
  tuesday: 2,
  mangalvar: 2,
  mangalwar: 2,
  mangal: 2,
  मंगलवार: 2,
  मंगल: 2,
  ट्यूजडे: 2,
  wednesday: 3,
  budhvar: 3,
  budhwar: 3,
  budh: 3,
  बुधवार: 3,
  वेडनेसडे: 3,
  thursday: 4,
  guruvar: 4,
  guruwar: 4,
  veervar: 4,
  brihaspativar: 4,
  गुरुवार: 4,
  वीरवार: 4,
  बृहस्पतिवार: 4,
  थर्सडे: 4,
  friday: 5,
  shukravar: 5,
  shukrawar: 5,
  shukra: 5,
  शुक्रवार: 5,
  फ्राइडे: 5,
  saturday: 6,
  shanivar: 6,
  shaniwar: 6,
  shani: 6,
  शनिवार: 6,
  शनि: 6,
  सैटरडे: 6,
};

const DATE_WORDS = new Set(["tarikh", "tareekh", "tarik", "तारीख", "तारीक", "date"]);

/** Most recent occurrence of a weekday on or before `today`. */
export function lastWeekday(today: ISODate, dow: number): ISODate {
  const diff = (weekday(today) - dow + 7) % 7;
  return addDays(today, -diff);
}

/**
 * Finds a date expression in tokens. Ledger entries are about the past, so "kal"
 * means yesterday and "Sunday" means the latest Sunday on or before today.
 * "15 tarikh" means the 15th of this month, or of last month if the 15th is still ahead.
 */
export function findDate(tokens: readonly string[], today: ISODate): DateSpan | undefined {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i] as string;
    const rel = RELATIVE[tok];
    if (rel !== undefined) {
      return { date: addDays(today, rel), start: i, end: i + 1, source: tok };
    }
    const dow = WEEKDAYS[tok];
    if (dow !== undefined) {
      return { date: lastWeekday(today, dow), start: i, end: i + 1, source: tok };
    }
    const next = tokens[i + 1];
    if (/^\d{1,2}$/.test(tok) && next !== undefined && DATE_WORDS.has(next)) {
      const day = Number(tok);
      const { y, m, day: td } = parseISO(today);
      if (day < 1 || day > 31) continue;
      let yy = y;
      let mm = m;
      if (day > td) {
        mm -= 1;
        if (mm === 0) {
          mm = 12;
          yy -= 1;
        }
      }
      const clamped = Math.min(day, daysInMonth(yy, mm));
      return { date: toISO(yy, mm, clamped), start: i, end: i + 2, source: `${tok} ${next}` };
    }
  }
  return undefined;
}
