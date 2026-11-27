import { describe, expect, it } from "vitest";
import { type InterpretWorker, interpret } from "../src/interpret/parse";
import { rupees } from "../src/money";

// Sat 28 Nov 2026
const TODAY = "2026-11-28";
const workers: InterpretWorker[] = [
  { id: "raju", name: "Raju", altName: "राजू", weeklyOff: 0 },
  { id: "sunita", name: "Sunita", altName: "सुनीता", weeklyOff: 0 },
  { id: "mohan", name: "Mohan", altName: "मोहन", weeklyOff: 0 },
];
const ctx = { workers, today: TODAY };
const brief = (text: string, c = ctx) =>
  interpret(text, c).entries.map((e) => [
    e.workerId ?? `?${e.workerText}`,
    e.type,
    e.date,
    e.amountPaise === null ? null : e.amountPaise / 100,
  ]);

describe("interpret: demo sentences", () => {
  it("three workers in one Hinglish sentence", () => {
    expect(
      brief("Raju half day tha, Sunita ko 500 advance diya, Mohan Sunday ko bhi aaya"),
    ).toEqual([
      ["raju", "half_day", TODAY, null],
      ["sunita", "advance", TODAY, 500],
      ["mohan", "extra_day", "2026-11-22", null],
    ]);
  });

  it("the same sentence as Chrome returns it in Devanagari", () => {
    expect(brief("राजू हाफ डे था सुनीता को 500 एडवांस दिया मोहन संडे को भी आया")).toEqual([
      ["raju", "half_day", TODAY, null],
      ["sunita", "advance", TODAY, 500],
      ["mohan", "extra_day", "2026-11-22", null],
    ]);
  });

  it("score is high when everything was understood", () => {
    expect(interpret("Raju half day tha, Sunita ko 500 advance diya", ctx).score).toBeGreaterThan(
      0.9,
    );
  });
});
