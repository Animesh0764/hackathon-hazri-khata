import { describe, expect, it } from "vitest";
import { formatINR, rupees, toRupees } from "../src/money";

describe("money", () => {
  it("converts rupees to integer paise", () => {
    expect(rupees(600)).toBe(60000);
    expect(rupees(0.1 + 0.2)).toBe(30);
    expect(toRupees(1060000)).toBe(10600);
  });

  it.each([
    [0, "₹0"],
    [rupees(500), "₹500"],
    [rupees(10600), "₹10,600"],
    [rupees(123456), "₹1,23,456"],
    [rupees(12345678), "₹1,23,45,678"],
    [rupees(250.5), "₹250.50"],
    [-rupees(2000), "-₹2,000"],
  ])("formats %i paise as %s", (p, expected) => {
    expect(formatINR(p)).toBe(expected);
  });
});
