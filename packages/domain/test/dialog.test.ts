import { describe, expect, it } from "vitest";
import { handleReply, pickBest, resolveNewWorker, startTurn } from "../src/dialog/entry";
import { dateWords, questionText, readBack } from "../src/dialog/prompts";
import { type InterpretWorker, interpret } from "../src/interpret/parse";
import { rupees } from "../src/money";

const TODAY = "2026-11-28";
const workers: InterpretWorker[] = [
  { id: "raju", name: "Raju", altName: "राजू", weeklyOff: 0 },
  { id: "sunita", name: "Sunita", altName: "सुनीता", weeklyOff: 0 },
  { id: "mohan", name: "Mohan", altName: "मोहन", weeklyOff: 0 },
];
const ctx = { workers, today: TODAY };
const NAMES: Record<string, string> = {
  raju: "राजू",
  sunita: "सुनीता",
  mohan: "मोहन",
  r1: "बड़ा राजू",
  r2: "छोटा राजू",
};
const names = (id: string) => NAMES[id] ?? id;
const turnOf = (text: string, c = ctx) => startTurn(interpret(text, c));

describe("read-back", () => {
  it("reads the demo sentence back in Hindi", () => {
    const t = turnOf("Raju half day tha, Sunita ko 500 advance diya, Mohan Sunday ko bhi aaya");
    expect(readBack(t.entries, names, TODAY, "hi")).toBe(
      "राजू — हाफ डे। सुनीता — 500 रुपये एडवांस। मोहन — 22 नवंबर, एक्स्ट्रा दिन। ठीक है?",
    );
  });
  it("names relative days", () => {
    expect(dateWords("2026-11-27", TODAY, "hi")).toBe("कल");
    expect(dateWords("2026-11-26", TODAY, "en")).toBe("day before yesterday");
  });
});

describe("handleReply", () => {
  const demo = () => turnOf("Raju half day tha, Sunita ko 500 advance diya");

  it.each(["haan", "हाँ", "theek hai", "ji haan", "ok", "sahi hai"])("'%s' saves", (reply) => {
    expect(handleReply(demo(), reply, ctx).kind).toBe("save");
  });

  it("'nahi, 400 tha' fixes the amount instead of adding an entry", () => {
    const r = handleReply(demo(), "nahi, 400 tha", ctx);
    expect(r.kind).toBe("updated");
    if (r.kind !== "updated") return;
    expect(r.turn.entries).toHaveLength(2);
    expect(r.turn.entries.find((e) => e.workerId === "sunita")?.amountPaise).toBe(rupees(400));
  });

  it("'Sunita ko 400' fixes the named worker's amount", () => {
    const t = turnOf("Raju ko 200 advance, Sunita ko 500 advance");
    const r = handleReply(t, "nahi Raju ko 300", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries.map((e) => e.amountPaise)).toEqual([rupees(300), rupees(500)]);
  });

  it("'nahi, Raju poora din tha' changes attendance", () => {
    const r = handleReply(demo(), "nahi, Raju poora din tha", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries.find((e) => e.workerId === "raju")?.type).toBe("present");
  });

  it("'Sunita wala hatao' removes only Sunita", () => {
    const r = handleReply(demo(), "Sunita wala hatao", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries.map((e) => e.workerId)).toEqual(["raju"]);
  });

  it("removing the last entry discards the turn", () => {
    expect(handleReply(turnOf("Raju aaya"), "hatao", ctx).kind).toBe("discard");
  });

  it("'ruko' discards, 'dobara' repeats, bare 'nahi' asks what to change", () => {
    expect(handleReply(demo(), "ruko", ctx).kind).toBe("discard");
    expect(handleReply(demo(), "dobara bolo", ctx).kind).toBe("repeat");
    expect(handleReply(demo(), "nahi", ctx).kind).toBe("what_wrong");
  });

  it("adds more entries said during confirmation", () => {
    const r = handleReply(demo(), "aur Mohan bhi aaya", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries.map((e) => e.workerId)).toEqual(["raju", "sunita", "mohan"]);
    expect(new Set(r.turn.entries.map((e) => e.key)).size).toBe(3);
  });

  it("does not save while a question is open", () => {
    const t = turnOf("Sunita ko 500 diya");
    expect(t.questions[0]?.kind).toBe("money_type");
    expect(handleReply(t, "haan", ctx).kind).toBe("not_understood");
  });

  it("gibberish is not understood and changes nothing", () => {
    const t = demo();
    const r = handleReply(t, "chai peeni hai", ctx);
    expect(r).toEqual({ kind: "not_understood", turn: t });
  });
});

describe("clarifying questions", () => {
  it("advance or salary?", () => {
    const t = turnOf("Sunita ko 500 diya");
    expect(questionText(t.questions[0]!, t.entries, names, "hi")).toBe(
      "सुनीता को 500 रुपये एडवांस था या तनख्वाह?",
    );
    const r = handleReply(t, "advance", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries[0]?.type).toBe("advance");
    expect(r.turn.questions).toEqual([]);
    expect(handleReply(r.turn, "haan", ctx).kind).toBe("save");
  });

  it("how much?", () => {
    const t = turnOf("Raju ko advance diya");
    const r = handleReply(t, "dedh hazaar", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries[0]?.amountPaise).toBe(rupees(1500));
    expect(r.turn.questions).toEqual([]);
  });

  describe("two Rajus", () => {
    const two: InterpretWorker[] = [
      { id: "r1", name: "Raju Yadav", nicknames: ["bada raju"] },
      { id: "r2", name: "Raju Kumar", nicknames: ["chhota raju"] },
    ];
    const c2 = { workers: two, today: TODAY };

    it("asks which Raju, once for both entries", () => {
      const t = turnOf("Raju aaya aur 500 advance liya", c2);
      expect(t.questions.filter((q) => q.kind === "which_worker")).toHaveLength(1);
      expect(questionText(t.questions[0]!, t.entries, names, "hi")).toBe(
        "बड़ा राजू या छोटा राजू — कौन सा raju?",
      );
    });

    it.each([["bada"], ["bada raju"], ["Raju Yadav"], ["pehla"]])(
      "answer '%s' picks Raju Yadav",
      (reply) => {
        const t = turnOf("Raju aaya aur 500 advance liya", c2);
        const r = handleReply(t, reply, c2);
        if (r.kind !== "updated") throw new Error(`${reply}: ${r.kind}`);
        expect(r.turn.entries.map((e) => e.workerId)).toEqual(["r1", "r1"]);
        expect(r.turn.questions).toEqual([]);
      },
    );
  });

  describe("unknown worker", () => {
    it("offers to add the worker", () => {
      const t = turnOf("Sonu nahi aaya");
      expect(questionText(t.questions[0]!, t.entries, names, "hi")).toBe(
        "sonu लिस्ट में नहीं है। नया वर्कर जोड़ना है?",
      );
      const r = handleReply(t, "haan", ctx);
      expect(r.kind).toBe("add_worker");
      if (r.kind !== "add_worker") return;
      expect(r.name).toBe("sonu");
      const done = resolveNewWorker(r.turn, "sonu", "sonu-id");
      expect(done.entries[0]?.workerId).toBe("sonu-id");
      expect(done.questions).toEqual([]);
    });

    it("'nahi, Raju tha' moves the entry to Raju", () => {
      const r = handleReply(turnOf("Sonu nahi aaya"), "nahi, Raju tha", ctx);
      if (r.kind !== "updated") throw new Error(r.kind);
      expect(r.turn.entries[0]?.workerId).toBe("raju");
    });

    it("'hatao' drops it", () => {
      expect(handleReply(turnOf("Sonu nahi aaya"), "hatao", ctx).kind).toBe("discard");
    });
  });
});

describe("pickBest across recogniser alternatives", () => {
  it("prefers the reading that understood more", () => {
    const best = pickBest(["raju half the tha", "Raju half day tha"], ctx);
    expect(best.entries[0]).toMatchObject({ workerId: "raju", type: "half_day" });
  });

  it("asks when two readings differ only in the amount", () => {
    const best = pickBest(["Sunita ko 500 advance diya", "Sunita ko 5000 advance diya"], ctx);
    const q = best.questions.find((x) => x.kind === "amount_choice");
    expect(q?.options).toEqual([String(rupees(500)), String(rupees(5000))]);
    expect(questionText(q!, best.entries, names, "hi")).toBe("सुनीता को 500 दिया या 5,000?");
    const r = handleReply(startTurn(best), "5000", ctx);
    if (r.kind !== "updated") throw new Error(r.kind);
    expect(r.turn.entries[0]?.amountPaise).toBe(rupees(5000));
    expect(r.turn.questions).toEqual([]);
  });

  it("handles an empty list", () => {
    expect(pickBest([], ctx).intent).toBe("unknown");
  });
});

describe("queries", () => {
  it("recognises a pay question", () => {
    const q = interpret("Raju ka is mahine kitna bana?", ctx);
    expect(q.intent).toBe("query");
    expect(q.queryWorkerIds).toEqual(["raju"]);
    expect(interpret("राजू का कितना बना", ctx).queryWorkerIds).toEqual(["raju"]);
  });
});
