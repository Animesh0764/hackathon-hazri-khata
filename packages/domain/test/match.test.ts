import { describe, expect, it } from "vitest";
import { normalize, tokenize } from "../src/text/normalize";
import { buildWorkerIndex, findWorkerMentions, type NamedWorker } from "../src/workers/match";

const workers: NamedWorker[] = [
  { id: "raju", name: "Raju", altName: "राजू" },
  { id: "sunita", name: "Sunita", altName: "सुनीता" },
  { id: "mohan", name: "Mohan" },
];
const index = buildWorkerIndex(workers);
const mentions = (s: string, idx = index) => findWorkerMentions(tokenize(normalize(s)), idx);

describe("findWorkerMentions", () => {
  it("finds several workers in one Roman sentence", () => {
    const m = mentions("Raju half day tha, Sunita ko 500 advance diya, Mohan Sunday ko bhi aaya");
    expect(m.map((x) => x.candidates)).toEqual([["raju"], ["sunita"], ["mohan"]]);
    expect(m.every((x) => x.score === 1)).toBe(true);
  });

  it("matches Devanagari speech against Roman names", () => {
    const m = mentions("राजू हाफ डे था, मोहन नहीं आया");
    expect(m.map((x) => x.candidates)).toEqual([["raju"], ["mohan"]]);
  });

  it("tolerates spelling noise from the recogniser", () => {
    expect(mentions("Rajoo aaya")[0]?.candidates).toEqual(["raju"]);
    const near = mentions("Sunitha aayi")[0];
    expect(near?.candidates).toEqual(["sunita"]);
  });

  it("does not turn ordinary words into names", () => {
    expect(mentions("aaj sab aaye, 500 diya")).toEqual([]);
  });

  it("flags two workers with the same first name as ambiguous", () => {
    const idx = buildWorkerIndex([
      { id: "r1", name: "Raju Yadav", nicknames: ["bada raju"] },
      { id: "r2", name: "Raju Kumar", nicknames: ["chhota raju"] },
    ]);
    expect(mentions("Raju aaya", idx)[0]?.candidates.sort()).toEqual(["r1", "r2"]);
    expect(mentions("bada Raju aaya", idx)[0]?.candidates).toEqual(["r1"]);
    expect(mentions("chhota raju nahi aaya", idx)[0]?.candidates).toEqual(["r2"]);
    expect(mentions("Raju Kumar aaya", idx)[0]?.candidates).toEqual(["r2"]);
  });
});
