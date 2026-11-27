import { describe, expect, it } from "vitest";
import { normalize, tokenize } from "../src/text/normalize";
import { editDistance, phoneticKey, phraseKey } from "../src/text/phonetic";
import { transliterate } from "../src/text/transliterate";

describe("normalize", () => {
  it.each([
    [
      "Raju half day tha, Sunita ko 500 advance diya.",
      "raju half day tha , sunita ko 500 advance diya",
    ],
    ["राजू हाफ डे था। सुनीता को ५०० दिया", "राजू हाफ डे था , सुनीता को 500 दिया"],
    ["₹1,500 diya", "1500 diya"],
    ["Rs.2000 advance", "2000 advance"],
    ["5k advance", "5000 advance"],
    ["1,20,000", "120000"],
    ["तनख़्वाह दे दी", "तनख्वाह दे दी"],
    ["पाँच सौ", "पांच सौ"],
    ["  Raju   aaya?? ", "raju aaya"],
  ])("%s", (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it("tokenizes with separators as their own tokens", () => {
    expect(tokenize(normalize("Raju aaya, Sunita nahi"))).toEqual([
      "raju",
      "aaya",
      ",",
      "sunita",
      "nahi",
    ]);
    expect(tokenize("")).toEqual([]);
  });
});

describe("transliterate", () => {
  it.each([
    ["राजू", "raajuu"],
    ["सुनीता", "suniitaa"],
    ["मोहन", "mohan"],
    ["राकेश", "raakesh"],
    ["पप्पू", "pappuu"],
    ["सोनू", "sonuu"],
    ["Raju", "Raju"],
  ])("%s → %s", (dev, lat) => {
    expect(transliterate(dev)).toBe(lat);
  });
});

describe("phoneticKey: one key per spoken name, any script or spelling", () => {
  it.each([
    [["Raju", "Rajoo", "राजू", "राजु", "RAJU"], "raju"],
    [["Sunita", "Suneeta", "सुनीता"], "sunita"],
    [["Mohan", "मोहन"], "mohan"],
    [["Rakesh", "राकेश"], "rakes"],
    [["Pappu", "Papu", "पप्पू"], "papu"],
    [["Sonu", "Sonoo", "सोनू"], "sonu"],
    [["Bunty", "Bunti"], "bunti"],
  ])("%j → %s", (variants, key) => {
    for (const v of variants) expect(phoneticKey(v)).toBe(key);
  });

  it("keeps different names apart", () => {
    expect(phoneticKey("Raju")).not.toBe(phoneticKey("Rani"));
    expect(phoneticKey("Mohan")).not.toBe(phoneticKey("Sohan"));
  });

  it("builds phrase keys for nicknames", () => {
    expect(phraseKey("Bada Raju")).toBe(phraseKey("बड़ा राजू"));
  });
});

describe("editDistance", () => {
  it.each([
    ["raju", "raju", 0],
    ["raju", "rajy", 1],
    ["sunita", "sunit", 1],
    ["", "abc", 3],
    ["kitten", "sitting", 3],
  ])("%s ↔ %s = %i", (a, b, d) => {
    expect(editDistance(a, b)).toBe(d);
    expect(editDistance(b, a)).toBe(d);
  });
});
