import { randomBytes, randomUUID } from "node:crypto";
import type { LedgerEntry, PayrollRules, PayrollWorker, PayType, Rate } from "@hk/domain";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import * as t from "../db/schema";

export type BusinessRow = typeof t.business.$inferSelect;
export type WorkerRow = typeof t.worker.$inferSelect;
export type RateRow = typeof t.rate.$inferSelect;
export type EntryRow = typeof t.entry.$inferSelect;

export interface WorkerView extends WorkerRow {
  rates: Rate[];
  currentRate: Rate | null;
}

export interface NewWorker {
  name: string;
  nicknames?: string[] | undefined;
  payType: PayType;
  ratePaise: number;
  weeklyOff?: number | null | undefined;
  joinedOn: string;
  phone?: string | null | undefined;
}

export type NewEntry = Omit<LedgerEntry, "id" | "createdAt"> & {
  utteranceId?: string | null | undefined;
};

const BUSINESS_ID = "main";

const toRate = (r: RateRow): Rate => ({
  payType: r.payType,
  amountPaise: r.amountPaise,
  effectiveFrom: r.effectiveFrom,
});

export const toLedgerEntry = (e: EntryRow): LedgerEntry => ({
  id: e.id,
  workerId: e.workerId,
  type: e.type as LedgerEntry["type"],
  date: e.date,
  amountPaise: e.amountPaise ?? undefined,
  label: e.label ?? undefined,
  supersedesId: e.supersedesId ?? undefined,
  source: e.source as LedgerEntry["source"],
  transcript: e.transcript ?? undefined,
  createdAt: e.createdAt,
});

/** Data access. No business rules here: those live in @hk/domain and the services. */
export class Store {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private lastStamp = 0;

  /** Strictly increasing timestamps, so rows written in the same millisecond keep their order. */
  private stamp() {
    const t = Math.max(this.now().getTime(), this.lastStamp + 1);
    this.lastStamp = t;
    return new Date(t).toISOString();
  }

  // ---- business ----
  getBusiness(): BusinessRow | undefined {
    return this.db.select().from(t.business).where(eq(t.business.id, BUSINESS_ID)).get();
  }

  saveBusiness(b: Omit<BusinessRow, "id" | "createdAt">): BusinessRow {
    const existing = this.getBusiness();
    if (existing) {
      this.db.update(t.business).set(b).where(eq(t.business.id, BUSINESS_ID)).run();
    } else {
      this.db
        .insert(t.business)
        .values({ ...b, id: BUSINESS_ID, createdAt: this.stamp() })
        .run();
    }
    return this.getBusiness() as BusinessRow;
  }

  rules(): PayrollRules {
    const b = this.getBusiness();
    return {
      monthDivisor: b?.monthDivisor ?? "30",
      deductionCapPct: b ? b.deductionCapPct : 50,
    };
  }

  // ---- workers ----
  listWorkers(opts: { includeInactive?: boolean } = {}): WorkerView[] {
    const rows = this.db
      .select()
      .from(t.worker)
      .orderBy(asc(t.worker.createdAt), asc(t.worker.name))
      .all();
    const visible = opts.includeInactive ? rows : rows.filter((w) => w.active);
    if (!visible.length) return [];
    const rates = this.db
      .select()
      .from(t.rate)
      .where(
        inArray(
          t.rate.workerId,
          visible.map((w) => w.id),
        ),
      )
      .orderBy(asc(t.rate.effectiveFrom), asc(t.rate.createdAt))
      .all();
    return visible.map((w) => {
      const rs = rates.filter((r) => r.workerId === w.id).map(toRate);
      return { ...w, rates: rs, currentRate: rs.at(-1) ?? null };
    });
  }

  getWorker(id: string): WorkerView | undefined {
    return this.listWorkers({ includeInactive: true }).find((w) => w.id === id);
  }

  getWorkerByToken(token: string): WorkerView | undefined {
    return this.listWorkers({ includeInactive: true }).find((w) => w.shareToken === token);
  }

  createWorker(n: NewWorker): WorkerView {
    const id = randomUUID();
    const stamp = this.stamp();
    this.db.transaction((tx) => {
      tx.insert(t.worker)
        .values({
          id,
          name: n.name.trim(),
          nicknames: n.nicknames ?? [],
          shareToken: randomBytes(12).toString("base64url"),
          weeklyOff: n.weeklyOff === undefined ? (this.getBusiness()?.weeklyOff ?? 0) : n.weeklyOff,
          joinedOn: n.joinedOn,
          phone: n.phone ?? null,
          createdAt: stamp,
        })
        .run();
      tx.insert(t.rate)
        .values({
          id: randomUUID(),
          workerId: id,
          payType: n.payType,
          amountPaise: n.ratePaise,
          effectiveFrom: n.joinedOn,
          createdAt: stamp,
        })
        .run();
    });
    return this.getWorker(id) as WorkerView;
  }

  updateWorker(
    id: string,
    patch: Partial<
      Pick<WorkerRow, "name" | "nicknames" | "weeklyOff" | "phone" | "active" | "leftOn">
    >,
  ): WorkerView | undefined {
    if (!this.getWorker(id)) return undefined;
    this.db.update(t.worker).set(patch).where(eq(t.worker.id, id)).run();
    return this.getWorker(id);
  }

  addRate(workerId: string, r: Rate): WorkerView | undefined {
    if (!this.getWorker(workerId)) return undefined;
    this.db
      .insert(t.rate)
      .values({ id: randomUUID(), workerId, ...r, createdAt: this.stamp() })
      .run();
    return this.getWorker(workerId);
  }

  payrollWorker(w: WorkerView): PayrollWorker {
    return {
      id: w.id,
      joinedOn: w.joinedOn,
      leftOn: w.leftOn ?? undefined,
      weeklyOff: w.weeklyOff,
      rates: w.rates,
    };
  }

  // ---- entries ----
  entriesFor(workerId?: string): LedgerEntry[] {
    const q = this.db.select().from(t.entry);
    const rows = (workerId ? q.where(eq(t.entry.workerId, workerId)) : q)
      .orderBy(asc(t.entry.createdAt))
      .all();
    return rows.map(toLedgerEntry);
  }

  entriesForUtterance(utteranceId: string): LedgerEntry[] {
    return this.db
      .select()
      .from(t.entry)
      .where(eq(t.entry.utteranceId, utteranceId))
      .all()
      .map(toLedgerEntry);
  }

  getEntry(id: string): LedgerEntry | undefined {
    const row = this.db.select().from(t.entry).where(eq(t.entry.id, id)).get();
    return row ? toLedgerEntry(row) : undefined;
  }

  insertEntries(rows: NewEntry[]): LedgerEntry[] {
    const ids: string[] = [];
    this.db.transaction((tx) => {
      rows.forEach((r) => {
        const id = randomUUID();
        ids.push(id);
        tx.insert(t.entry)
          .values({
            id,
            workerId: r.workerId,
            type: r.type,
            date: r.date,
            amountPaise: r.amountPaise ?? null,
            label: r.label ?? null,
            supersedesId: r.supersedesId ?? null,
            source: r.source,
            transcript: r.transcript ?? null,
            utteranceId: r.utteranceId ?? null,
            createdAt: this.stamp(),
          })
          .run();
      });
    });
    return ids.map((id) => this.getEntry(id) as LedgerEntry);
  }

  // ---- utterances ----
  logUtterance(u: {
    transcript: string;
    alternates: string[];
    interpreter: string;
    score: number;
  }): string {
    const id = randomUUID();
    this.db
      .insert(t.utterance)
      .values({ id, ...u, createdAt: this.stamp() })
      .run();
    return id;
  }

  setUtteranceOutcome(id: string, outcome: "saved" | "edited" | "discarded"): void {
    this.db.update(t.utterance).set({ outcome }).where(eq(t.utterance.id, id)).run();
  }

  utteranceStats(): { total: number; saved: number; edited: number; discarded: number } {
    const rows = this.db.select({ outcome: t.utterance.outcome }).from(t.utterance).all();
    const count = (o: string) => rows.filter((r) => r.outcome === o).length;
    return {
      total: rows.length,
      saved: count("saved"),
      edited: count("edited"),
      discarded: count("discarded"),
    };
  }

  /** latest effective attendance row for a worker on a date (used for supersede-on-save) */
  attendanceRowsOn(workerId: string, date: string): EntryRow[] {
    return this.db
      .select()
      .from(t.entry)
      .where(and(eq(t.entry.workerId, workerId), eq(t.entry.date, date)))
      .orderBy(asc(t.entry.createdAt))
      .all();
  }
}
