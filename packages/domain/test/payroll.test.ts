import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, datesInMonth, weekday } from "../src/dates/resolve";
import type { LedgerEntry, PayrollWorker } from "../src/ledger/types";
import { rupees } from "../src/money";
import { computeStatement, rateOn } from "../src/payroll/compute";
import { explainStatement } from "../src/payroll/explain";

let n = 0;
const entry = (
  workerId: string,
  type: LedgerEntry["type"],
  date: string,
  amount?: number,
): LedgerEntry => ({
  id: `t${++n}`,
  workerId,
  type,
  date,
  amountPaise: amount === undefined ? undefined : rupees(amount),
  source: "seed",
  createdAt: `${date}T12:00:00Z`,
});

const raju: PayrollWorker = {
  id: "raju",
  joinedOn: "2026-10-01",
  weeklyOff: 0,
  rates: [{ payType: "daily", amountPaise: rupees(600), effectiveFrom: "2026-10-01" }],
};

const sunita: PayrollWorker = {
  id: "sunita",
  joinedOn: "2026-10-01",
  weeklyOff: 0,
  rates: [{ payType: "monthly", amountPaise: rupees(12000), effectiveFrom: "2026-10-01" }],
};

const novDays = datesInMonth("2026-11");
const workdays = novDays.filter((d) => weekday(d) !== 0);

describe("daily wages", () => {
  it("20 full days + 2 half days at ₹600, ₹2,000 advance → ₹10,600 (the pitch example)", () => {
    const rows = [
      ...workdays.slice(0, 20).map((d) => entry("raju", "present", d)),
      ...workdays.slice(20, 22).map((d) => entry("raju", "half_day", d)),
      entry("raju", "advance", "2026-11-05", 2000),
    ];
    const s = computeStatement(raju, rows, "2026-11", "2026-11-30");
    expect(s.days).toMatchObject({ present: 20, halfDay: 2 });
    expect(s.grossPaise).toBe(rupees(12600));
    expect(s.recoveredPaise).toBe(rupees(2000));
    expect(s.netPaise).toBe(rupees(10600));
    expect(s.carryOutPaise).toBe(0);
  });

  it("pays nothing for absent and unmarked days", () => {
    const rows = [entry("raju", "present", "2026-11-02"), entry("raju", "absent", "2026-11-03")];
    const s = computeStatement(raju, rows, "2026-11", "2026-11-04");
    expect(s.grossPaise).toBe(rupees(600));
    expect(s.days.absent).toBe(1);
    expect(s.days.unmarked).toBe(1); // 4 Nov
    expect(s.days.weeklyOff).toBe(1); // Sunday 1 Nov
  });

  it("caps advance recovery at 50% of wages and carries the rest forward", () => {
    const rows = [
      ...workdays.slice(0, 5).map((d) => entry("raju", "present", d)),
      entry("raju", "advance", "2026-11-02", 5000),
    ];
    const nov = computeStatement(raju, rows, "2026-11", "2026-11-30");
    expect(nov.grossPaise).toBe(rupees(3000));
    expect(nov.recoveredPaise).toBe(rupees(1500));
    expect(nov.capApplied).toBe(true);
    expect(nov.netPaise).toBe(rupees(1500));
    expect(nov.carryOutPaise).toBe(rupees(3500));

    const decRows = [
      ...rows,
      ...["2026-12-01", "2026-12-02"].map((d) => entry("raju", "present", d)),
    ];
    const dec = computeStatement(raju, decRows, "2026-12", "2026-12-31");
    expect(dec.carryInPaise).toBe(rupees(3500));
    expect(dec.recoveredPaise).toBe(rupees(600));
    expect(dec.carryOutPaise).toBe(rupees(2900));
  });

  it("recovers the full advance when the cap is switched off", () => {
    const rows = [
      entry("raju", "present", "2026-11-02"),
      entry("raju", "advance", "2026-11-02", 500),
    ];
    const s = computeStatement(raju, rows, "2026-11", "2026-11-30", {
      monthDivisor: "30",
      deductionCapPct: null,
    });
    expect(s.recoveredPaise).toBe(rupees(500));
    expect(s.netPaise).toBe(rupees(100));
  });

  it("counts an opening balance as an advance owed", () => {
    const rows = [
      ...workdays.slice(0, 10).map((d) => entry("raju", "present", d)),
      entry("raju", "opening_balance", "2026-11-01", 1500),
    ];
    const s = computeStatement(raju, rows, "2026-11", "2026-11-30");
    expect(s.recoveredPaise).toBe(rupees(1500));
    expect(s.netPaise).toBe(rupees(4500));
  });

  it("subtracts wages already paid, and turns overpayment into an advance", () => {
    const rows = [
      entry("raju", "present", "2026-11-02"),
      entry("raju", "wage_paid", "2026-11-02", 1000),
    ];
    const s = computeStatement(raju, rows, "2026-11", "2026-11-30");
    expect(s.netPaise).toBe(0);
    expect(s.carryOutPaise).toBe(rupees(400));
  });

  it("uses the rate in force on each day", () => {
    const w: PayrollWorker = {
      ...raju,
      rates: [
        ...raju.rates,
        { payType: "daily", amountPaise: rupees(650), effectiveFrom: "2026-11-16" },
      ],
    };
    const rows = [entry("raju", "present", "2026-11-10"), entry("raju", "present", "2026-11-20")];
    const s = computeStatement(w, rows, "2026-11", "2026-11-30");
    expect(s.grossPaise).toBe(rupees(1250));
    expect(s.ratePaise).toBe(rupees(650));
    expect(rateOn(w.rates, "2026-09-30")).toBeUndefined();
  });

  it("only counts days up to asOf in a running month", () => {
    const rows = [entry("raju", "present", "2026-11-02"), entry("raju", "present", "2026-11-20")];
    expect(computeStatement(raju, rows, "2026-11", "2026-11-10").grossPaise).toBe(rupees(600));
  });

  it("ignores corrected entries", () => {
    const a = entry("raju", "advance", "2026-11-02", 500);
    const fix = { ...entry("raju", "advance", "2026-11-02", 400), supersedesId: a.id };
    const rows = [entry("raju", "present", "2026-11-02"), a, fix];
    expect(computeStatement(raju, rows, "2026-11", "2026-11-30").recoveredPaise).toBe(rupees(300));
  });
});

describe("monthly salary", () => {
  it("pays the full salary for a full month with no absences", () => {
    const s = computeStatement(sunita, [], "2026-11", "2026-11-30");
    expect(s.grossPaise).toBe(rupees(12000));
    expect(s.days.unmarked).toBe(25); // 30 days − 5 Sundays
  });

  it("cuts salary/30 per absence and half for a half day", () => {
    const rows = [
      entry("sunita", "absent", "2026-11-03"),
      entry("sunita", "absent", "2026-11-04"),
      entry("sunita", "half_day", "2026-11-05"),
    ];
    const s = computeStatement(sunita, rows, "2026-11", "2026-11-30");
    expect(s.absenceDeductionPaise).toBe(rupees(1000));
    expect(s.grossPaise).toBe(rupees(11000));
  });

  it("adds a day for working on the weekly off", () => {
    const s = computeStatement(
      sunita,
      [entry("sunita", "present", "2026-11-22")],
      "2026-11",
      "2026-11-30",
    );
    expect(s.extraPaise).toBe(rupees(400));
    expect(s.grossPaise).toBe(rupees(12400));
  });

  it("prorates a month that is still running, and a mid-month joiner", () => {
    expect(computeStatement(sunita, [], "2026-11", "2026-11-15").grossPaise).toBe(rupees(6000));
    const late = { ...sunita, joinedOn: "2026-11-16" };
    expect(computeStatement(late, [], "2026-11", "2026-11-30").grossPaise).toBe(rupees(6000));
  });

  it("can value a day as salary / days in month", () => {
    const s = computeStatement(
      sunita,
      [entry("sunita", "absent", "2026-11-03")],
      "2026-11",
      "2026-11-30",
      {
        monthDivisor: "days_in_month",
        deductionCapPct: 50,
      },
    );
    expect(s.absenceDeductionPaise).toBe(rupees(400));
  });
});

describe("statement invariants", () => {
  const types = ["present", "absent", "half_day", "extra_day", "advance", "wage_paid"] as const;
  const arbEntry = fc.record({
    type: fc.constantFrom(...types),
    day: fc.integer({ min: 0, max: 29 }),
    amount: fc.integer({ min: 1, max: 20000 }),
  });

  it("never pays a negative amount, never exceeds the cap, and balances", () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 40 }), fc.boolean(), (raw, monthly) => {
        const w = monthly ? sunita : raju;
        const rows = raw.map((r) =>
          entry(
            w.id,
            r.type,
            addDays("2026-11-01", r.day),
            r.type === "advance" || r.type === "wage_paid" ? r.amount : undefined,
          ),
        );
        const s = computeStatement(w, rows, "2026-11", "2026-11-30");
        expect(s.netPaise).toBeGreaterThanOrEqual(0);
        expect(s.recoveredPaise).toBeLessThanOrEqual(Math.round(s.grossPaise / 2));
        // what the worker gets + what was withheld or prepaid = what they earned, or more was owed
        expect(s.netPaise + s.recoveredPaise + s.wagePaidPaise).toBeGreaterThanOrEqual(
          s.grossPaise,
        );
        expect(s.carryInPaise + s.advancesThisMonthPaise - s.recoveredPaise).toBeLessThanOrEqual(
          s.carryOutPaise,
        );
      }),
    );
  });
});

describe("explainStatement", () => {
  const rows = [
    ...workdays.slice(0, 20).map((d) => entry("raju", "present", d)),
    ...workdays.slice(20, 22).map((d) => entry("raju", "half_day", d)),
    entry("raju", "advance", "2026-11-05", 2000),
  ];
  const s = computeStatement(raju, rows, "2026-11", "2026-11-30");

  it("speaks the same numbers as the statement, in Hindi", () => {
    const x = explainStatement(s, "राजू", "hi");
    expect(x.speech).toContain("नवंबर");
    expect(x.speech).toContain("20 पूरे दिन, 2 आधे दिन");
    expect(x.speech).toContain("12,600 रुपये बने");
    expect(x.speech).toContain("2,000 रुपये कटे");
    expect(x.speech).toContain("आपको 10,600 रुपये मिलने हैं");
    expect(x.lines.at(-1)).toEqual({ label: "देना है", amountPaise: rupees(10600), sign: "=" });
  });

  it("explains the cap in plain words", () => {
    const capped = computeStatement(
      raju,
      [entry("raju", "present", "2026-11-02"), entry("raju", "advance", "2026-11-02", 5000)],
      "2026-11",
      "2026-11-30",
    );
    const x = explainStatement(capped, "Raju", "hi");
    expect(x.speech).toContain("50%");
    expect(x.notes.join(" ")).toContain("Code on Wages");
  });

  it("has an English version", () => {
    expect(explainStatement(s, "Raju", "en").speech).toContain("To pay: ₹10,600.");
  });
});
