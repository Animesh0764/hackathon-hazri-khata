import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { effectiveEntries, withHistory } from "../src/ledger/project";
import type { LedgerEntry } from "../src/ledger/types";

let seq = 0;
const e = (p: Partial<LedgerEntry> & Pick<LedgerEntry, "type">): LedgerEntry => {
  seq++;
  return {
    id: p.id ?? `e${seq}`,
    workerId: "raju",
    date: "2026-11-02",
    source: "voice",
    createdAt: `2026-11-02T10:00:${String(seq % 60).padStart(2, "0")}Z`,
    ...p,
  };
};

describe("effectiveEntries", () => {
  it("keeps only the latest attendance mark for a worker and day", () => {
    const a = e({ type: "present", createdAt: "2026-11-02T09:00:00Z" });
    const b = e({ type: "half_day", createdAt: "2026-11-02T18:00:00Z" });
    expect(effectiveEntries([a, b]).map((x) => x.type)).toEqual(["half_day"]);
  });

  it("drops superseded rows and keeps the correction", () => {
    const a = e({ id: "a", type: "advance", amountPaise: 50000 });
    const b = e({ id: "b", type: "advance", amountPaise: 40000, supersedesId: "a" });
    expect(effectiveEntries([a, b]).map((x) => x.id)).toEqual(["b"]);
  });

  it("void removes its target and does not count itself", () => {
    const a = e({ id: "a", type: "advance", amountPaise: 50000 });
    const v = e({ id: "v", type: "void", supersedesId: "a" });
    expect(effectiveEntries([a, v])).toEqual([]);
  });

  it("does not merge different workers or different days", () => {
    const rows = [
      e({ type: "present" }),
      e({ type: "absent", workerId: "sunita" }),
      e({ type: "present", date: "2026-11-03" }),
    ];
    expect(effectiveEntries(rows)).toHaveLength(3);
  });

  it("money entries on the same day all count", () => {
    const rows = [
      e({ type: "advance", amountPaise: 100 }),
      e({ type: "advance", amountPaise: 200 }),
    ];
    expect(effectiveEntries(rows)).toHaveLength(2);
  });

  it("is independent of input order", () => {
    const rows = [
      e({ id: "x1", type: "present" }),
      e({ id: "x2", type: "absent" }),
      e({ id: "x3", type: "advance", amountPaise: 500 }),
      e({ id: "x4", type: "advance", amountPaise: 400, supersedesId: "x3" }),
      e({ id: "x5", type: "present", workerId: "mohan" }),
    ];
    fc.assert(
      fc.property(
        fc.shuffledSubarray(rows, { minLength: rows.length, maxLength: rows.length }),
        (shuffled) => {
          expect(
            effectiveEntries(shuffled)
              .map((r) => r.id)
              .sort(),
          ).toEqual(
            effectiveEntries(rows)
              .map((r) => r.id)
              .sort(),
          );
        },
      ),
    );
  });
});

describe("withHistory", () => {
  it("shows a corrected row once, with its old versions", () => {
    const a = e({ id: "a", type: "advance", amountPaise: 50000 });
    const b = e({ id: "b", type: "advance", amountPaise: 40000, supersedesId: "a" });
    const rows = withHistory([a, b]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.entry.id).toBe("b");
    expect(rows[0]?.history.map((h) => h.id)).toEqual(["a"]);
    expect(rows[0]?.inactive).toBe(false);
  });

  it("shows voided rows as inactive", () => {
    const a = e({ id: "a", type: "advance", amountPaise: 50000 });
    const v = e({ id: "v", type: "void", supersedesId: "a" });
    const rows = withHistory([a, v]);
    expect(rows).toEqual([{ entry: a, history: [], inactive: true }]);
  });
});
