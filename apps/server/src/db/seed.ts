import { addDays, rupees, weekday } from "@hk/domain";
import type { NewEntry, Store } from "../repos/store";

/**
 * Demo business so a judge sees a working ledger on first open:
 * Rakesh Press Wala with three workers and three weeks of entries ending yesterday.
 */
export function seedDemo(store: Store, today: string): void {
  store.saveBusiness({
    ownerName: "Rakesh",
    shopName: "Rakesh Press Wala",
    language: "hi",
    weeklyOff: 0,
    deductionCapPct: 50,
    monthDivisor: "30",
  });
  const joinedOn = addDays(today, -60);
  const raju = store.createWorker({
    name: "Raju",
    payType: "daily",
    ratePaise: rupees(600),
    joinedOn,
    weeklyOff: 0,
  });
  const sunita = store.createWorker({
    name: "Sunita",
    payType: "monthly",
    ratePaise: rupees(12000),
    joinedOn,
    weeklyOff: 0,
  });
  const mohan = store.createWorker({
    name: "Mohan",
    payType: "daily",
    ratePaise: rupees(500),
    joinedOn,
    weeklyOff: 0,
    nicknames: ["Mohan Bihar wala"],
  });

  const rows: NewEntry[] = [];
  for (let i = 21; i >= 1; i--) {
    const date = addDays(today, -i);
    if (weekday(date) === 0) continue;
    rows.push({
      workerId: raju.id,
      type: i % 6 === 0 ? "half_day" : "present",
      date,
      source: "seed",
    });
    rows.push({
      workerId: sunita.id,
      type: i === 9 || i === 10 ? "absent" : "present",
      date,
      source: "seed",
    });
    rows.push({ workerId: mohan.id, type: i === 4 ? "absent" : "present", date, source: "seed" });
  }
  rows.push({
    workerId: raju.id,
    type: "advance",
    date: addDays(today, -12),
    amountPaise: rupees(1000),
    source: "seed",
    transcript: "Raju ko 1000 advance diya",
  });
  rows.push({
    workerId: mohan.id,
    type: "advance",
    date: addDays(today, -5),
    amountPaise: rupees(300),
    label: "kharcha",
    source: "seed",
    transcript: "Mohan ko 300 kharcha diya",
  });
  store.insertEntries(rows);
}
