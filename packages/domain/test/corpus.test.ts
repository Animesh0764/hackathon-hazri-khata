import { describe, expect, it } from "vitest";
import { addDays } from "../src/dates/resolve";
import { type InterpretWorker, interpret } from "../src/interpret/parse";
import { type Case, CORPUS } from "./fixtures/utterances";

const TODAY = "2026-11-28";
export const CORPUS_WORKERS: InterpretWorker[] = [
  { id: "raju", name: "Raju", altName: "राजू", weeklyOff: 0 },
  { id: "sunita", name: "Sunita", altName: "सुनीता", weeklyOff: 0 },
  { id: "mohan", name: "Mohan", altName: "मोहन", weeklyOff: 0 },
  { id: "pappu", name: "Pappu", altName: "पप्पू", nicknames: ["Bunty"], weeklyOff: 0 },
];

function actual(c: Case) {
  const res = interpret(c.text, { workers: CORPUS_WORKERS, today: TODAY });
  const entries = res.entries.map((e) => [
    e.workerId ?? `?${e.workerText}`,
    e.type,
    e.date,
    e.amountPaise === null ? null : e.amountPaise / 100,
  ]);
  return { res, entries };
}

const expected = (c: Case) => c.expect.map(([w, t, off, amt]) => [w, t, addDays(TODAY, off), amt]);
const sortRows = (rows: unknown[][]) => [...rows].map((r) => JSON.stringify(r)).sort();

function passes(c: Case): boolean {
  const { res, entries } = actual(c);
  const ok = JSON.stringify(sortRows(entries)) === JSON.stringify(sortRows(expected(c)));
  const asksOk = (c.asks ?? []).every((k) => res.questions.some((q) => q.kind === k));
  return ok && asksOk;
}

describe("golden corpus", () => {
  it(`has at least 120 cases (has ${CORPUS.length})`, () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(120);
  });

  for (const c of CORPUS.filter((x) => x.demo)) {
    it(`demo: ${c.text}`, () => {
      const { res, entries } = actual(c);
      expect(sortRows(entries)).toEqual(sortRows(expected(c)));
      for (const k of c.asks ?? []) expect(res.questions.map((q) => q.kind)).toContain(k);
    });
  }

  it("understands at least 95% of the whole corpus", () => {
    const failures = CORPUS.filter((c) => !passes(c));
    const rate = 1 - failures.length / CORPUS.length;
    {
      console.log(
        `corpus: ${CORPUS.length - failures.length}/${CORPUS.length}\n` +
          failures
            .map((f) => `  ✗ ${f.text}\n      got ${JSON.stringify(actual(f).entries)}`)
            .join("\n"),
      );
    }
    expect(rate).toBeGreaterThanOrEqual(0.95);
  });
});
