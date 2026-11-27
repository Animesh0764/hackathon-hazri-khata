import {
  type AttendanceType,
  addDays,
  type EntrySource,
  effectiveEntries,
  isAttendance,
  isMoney,
  type LedgerEntry,
  type MoneyType,
} from "@hk/domain";
import { HttpError } from "../lib/http";
import type { NewEntry, Store } from "../repos/store";

export interface SaveRequest {
  utteranceId?: string | undefined;
  transcript?: string | undefined;
  source: EntrySource;
  edited?: boolean | undefined;
  entries: {
    workerId: string;
    type: AttendanceType | MoneyType;
    date: string;
    amountPaise?: number | null | undefined;
    label?: string | null | undefined;
  }[];
}

/**
 * Writes confirmed entries. Safe to retry: the same utteranceId never writes twice.
 * A new attendance mark for a day that already has one supersedes it, so history shows the change.
 */
export function saveEntries(store: Store, req: SaveRequest, today: string): LedgerEntry[] {
  if (req.utteranceId) {
    const already = store.entriesForUtterance(req.utteranceId);
    if (already.length) return already;
  }
  const effective = effectiveEntries(store.entriesFor());
  const rows: NewEntry[] = req.entries.map((e) => {
    const w = store.getWorker(e.workerId);
    if (!w) throw new HttpError(400, "unknown_worker", `No worker ${e.workerId}`);
    if (e.date > today) throw new HttpError(400, "future_date", `${e.date} is after ${today}`);
    if (e.date < addDays(today, -366)) throw new HttpError(400, "date_too_old", e.date);
    if (isMoney(e.type) && !(e.amountPaise && e.amountPaise > 0)) {
      throw new HttpError(400, "missing_amount", `${e.type} needs an amount`);
    }
    const previous = isAttendance(e.type)
      ? effective.find(
          (x) => x.workerId === e.workerId && x.date === e.date && isAttendance(x.type),
        )
      : undefined;
    return {
      workerId: e.workerId,
      type: e.type,
      date: e.date,
      amountPaise: isMoney(e.type) ? (e.amountPaise ?? undefined) : undefined,
      label: e.label ?? undefined,
      supersedesId: previous?.id,
      source: req.source,
      transcript: req.transcript,
      utteranceId: req.utteranceId ?? null,
    };
  });
  const saved = store.insertEntries(rows);
  if (req.utteranceId) store.setUtteranceOutcome(req.utteranceId, req.edited ? "edited" : "saved");
  return saved;
}

export function correctEntry(
  store: Store,
  id: string,
  patch: {
    type?: AttendanceType | MoneyType | undefined;
    amountPaise?: number | undefined;
    date?: string | undefined;
  },
  today: string,
): LedgerEntry {
  const old = store.getEntry(id);
  if (!old || old.type === "void") throw new HttpError(404, "not_found");
  const type = patch.type ?? old.type;
  const date = patch.date ?? old.date;
  if (date > today) throw new HttpError(400, "future_date");
  const amountPaise = isMoney(type as LedgerEntry["type"])
    ? (patch.amountPaise ?? old.amountPaise)
    : undefined;
  if (isMoney(type as LedgerEntry["type"]) && !(amountPaise && amountPaise > 0))
    throw new HttpError(400, "missing_amount");
  const [row] = store.insertEntries([
    {
      workerId: old.workerId,
      type,
      date,
      amountPaise,
      label: old.label,
      supersedesId: old.id,
      source: "tap",
    },
  ]);
  return row as LedgerEntry;
}

export function voidEntry(store: Store, id: string): LedgerEntry {
  const old = store.getEntry(id);
  if (!old || old.type === "void") throw new HttpError(404, "not_found");
  const [row] = store.insertEntries([
    { workerId: old.workerId, type: "void", date: old.date, supersedesId: old.id, source: "tap" },
  ]);
  return row as LedgerEntry;
}

export interface EntryWarning {
  entryKey: string;
  kind: "attendance_exists" | "duplicate_money";
  /** for attendance_exists: the mark already saved for that day */
  previousType?: string | undefined;
}

/** Things worth telling the owner before saving ("already marked present today"). */
export function warningsFor(
  store: Store,
  drafts: {
    key: string;
    workerId: string | null;
    type: string | null;
    date: string;
    amountPaise: number | null;
  }[],
  now: Date,
): EntryWarning[] {
  const all = store.entriesFor();
  const effective = effectiveEntries(all);
  const out: EntryWarning[] = [];
  for (const d of drafts) {
    if (!d.workerId || !d.type) continue;
    if (isAttendance(d.type as LedgerEntry["type"])) {
      const prev = effective.find(
        (x) => x.workerId === d.workerId && x.date === d.date && isAttendance(x.type),
      );
      if (prev && prev.type !== d.type)
        out.push({ entryKey: d.key, kind: "attendance_exists", previousType: prev.type });
    } else {
      const recent = effective.find(
        (x) =>
          x.workerId === d.workerId &&
          x.type === d.type &&
          x.date === d.date &&
          x.amountPaise === d.amountPaise &&
          now.getTime() - Date.parse(x.createdAt) < 10 * 60_000,
      );
      if (recent) out.push({ entryKey: d.key, kind: "duplicate_money" });
    }
  }
  return out;
}
