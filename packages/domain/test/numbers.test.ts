import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { findNumbers } from "../src/numbers/parse";
import { normalize, tokenize } from "../src/text/normalize";

const amounts = (s: string) => findNumbers(tokenize(normalize(s))).map((n) => n.value);

describe("findNumbers", () => {
  it.each([
    ["500", [500]],
    ["Sunita ko 500 advance diya", [500]],
    ["₹1,500", [1500]],
    ["5k", [5000]],
    ["dedh hazaar", [1500]],
    ["डेढ़ हज़ार", [1500]],
    ["dhai sau", [250]],
    ["ढाई सौ", [250]],
    ["saadhe paanch sau", [550]],
    ["साढ़े पांच सौ", [550]],
    ["paune do sau", [175]],
    ["sawa sau", [125]],
    ["do hazaar", [2000]],
    ["do hazaar paanch sau", [2500]],
    ["paanch sau pachaas", [550]],
    ["12 hazaar", [12000]],
    ["barah hazaar mahina", [12000]],
    ["बारह हज़ार महीना", [12000]],
    ["1 lakh 20 hazaar", [120000]],
    ["600 roz", [600]],
    ["500 rupaye", [500]],
    ["Raju 600 roz, Sunita 12 hazaar mahina", [600, 12000]],
    ["500 600", [500, 600]],
  ])("%s → %j", (input, expected) => {
    expect(amounts(input)).toEqual(expected);
  });

  it.each([
    ["de do", []],
    ["mere saath kaam karta hai", []],
    ["so Raju aaya", []],
    ["Raju aaya", []],
    ["aadha din", []],
  ])("ignores non-amount words: %s", (input, expected) => {
    expect(amounts(input)).toEqual(expected);
  });

  it("gives digits full confidence and spoken words slightly less", () => {
    const [d] = findNumbers(["500"]);
    const [w] = findNumbers(["paanch", "sau"]);
    expect(d?.confidence).toBe(1);
    expect(w?.confidence).toBeLessThan(1);
  });

  it("reports token spans", () => {
    const tokens = tokenize(normalize("Sunita ko dedh hazaar diya"));
    expect(findNumbers(tokens)).toEqual([{ value: 1500, start: 2, end: 4, confidence: 0.85 }]);
  });

  it("reads any whole rupee amount written in digits", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000_000 }), (n) => {
        expect(amounts(String(n))).toEqual([n]);
      }),
    );
  });
});
