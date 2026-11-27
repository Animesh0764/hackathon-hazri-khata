import { isAttendance, type LedgerEntry } from "./types";

const newerFirst = (a: LedgerEntry, b: LedgerEntry) =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

/**
 * The entries that currently count, derived from the full append-only history:
 *  - anything superseded (by a correction or a void) is dropped
 *  - void rows themselves never count
 *  - per worker and date, only the latest attendance mark counts
 * Pure and order-independent: the same set of rows always gives the same result.
 */
export function effectiveEntries(all: readonly LedgerEntry[]): LedgerEntry[] {
  const superseded = new Set(all.flatMap((e) => (e.supersedesId ? [e.supersedesId] : [])));
  const alive = all.filter((e) => !superseded.has(e.id) && e.type !== "void");

  const latestAttendance = new Map<string, LedgerEntry>();
  const out: LedgerEntry[] = [];
  for (const e of [...alive].sort(newerFirst)) {
    if (isAttendance(e.type)) {
      const k = `${e.workerId}|${e.date}`;
      if (latestAttendance.has(k)) continue;
      latestAttendance.set(k, e);
    }
    out.push(e);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

export interface EntryWithHistory {
  entry: LedgerEntry;
  /** older versions this entry replaced, newest first */
  history: LedgerEntry[];
  /** true when the entry no longer counts (replaced, voided, or a later mark for that day) */
  inactive: boolean;
}

/** For the ledger screen: every row, with its correction chain, newest first. */
export function withHistory(all: readonly LedgerEntry[]): EntryWithHistory[] {
  const byId = new Map(all.map((e) => [e.id, e]));
  const effective = new Set(effectiveEntries(all).map((e) => e.id));
  const replacedBy = new Map<string, LedgerEntry>();
  for (const e of all) if (e.supersedesId) replacedBy.set(e.supersedesId, e);

  const chain = (start: LedgerEntry): LedgerEntry[] => {
    const out: LedgerEntry[] = [];
    let cur = start.supersedesId ? byId.get(start.supersedesId) : undefined;
    while (cur) {
      out.push(cur);
      cur = cur.supersedesId ? byId.get(cur.supersedesId) : undefined;
    }
    return out;
  };

  const rows: EntryWithHistory[] = [];
  for (const e of all) {
    const by = replacedBy.get(e.id);
    if (e.type === "void") continue;
    if (by && by.type !== "void") continue; // shown inside its replacement's history
    rows.push({ entry: e, history: chain(e), inactive: Boolean(by) || !effective.has(e.id) });
  }
  return rows.sort((a, b) => newerFirst(a.entry, b.entry));
}
