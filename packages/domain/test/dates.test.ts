import { describe, expect, it } from "vitest";
import {
  addDays,
  datesInMonth,
  daysInMonth,
  findDate,
  lastWeekday,
  weekday,
} from "../src/dates/resolve";
import { normalize, tokenize } from "../src/text/normalize";

// 28 Nov 2026 is a Saturday.
const TODAY = "2026-11-28";
const dateOf = (s: string) => findDate(tokenize(normalize(s)), TODAY)?.date;

describe("calendar helpers", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("knows weekdays and month lengths", () => {
    expect(weekday(TODAY)).toBe(6);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(datesInMonth("2026-11")).toHaveLength(30);
  });
  it("finds the latest weekday on or before today", () => {
    expect(lastWeekday(TODAY, 6)).toBe(TODAY);
    expect(lastWeekday(TODAY, 0)).toBe("2026-11-22");
    expect(lastWeekday(TODAY, 5)).toBe("2026-11-27");
  });
});

describe("findDate", () => {
  it.each([
    ["aaj Raju aaya", TODAY],
    ["आज राजू आया", TODAY],
    ["kal Sunita nahi aayi", "2026-11-27"],
    ["कल", "2026-11-27"],
    ["parson", "2026-11-26"],
    ["Mohan Sunday ko bhi aaya", "2026-11-22"],
    ["इतवार को", "2026-11-22"],
    ["somvar", "2026-11-23"],
    ["15 tarikh ko", "2026-11-15"],
    ["30 tareekh", "2026-10-30"],
  ])("%s → %s", (input, date) => {
    expect(dateOf(input)).toBe(date);
  });

  it("returns undefined when no date is spoken", () => {
    expect(dateOf("Raju aaya")).toBeUndefined();
  });
});
