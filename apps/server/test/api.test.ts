import type { Interpretation } from "@hk/domain";
import { describe, expect, it } from "vitest";
import type { LlmInterpreter } from "../src/adapters/llm/port";
import { TODAY, testApp } from "./helpers";

const json = (body: unknown) => ({
  payload: JSON.stringify(body),
  headers: { "content-type": "application/json" },
});

async function setupShop() {
  const ctx = await testApp();
  const res = await ctx.app.inject({
    method: "POST",
    url: "/api/business/setup",
    ...json({
      today: TODAY,
      ownerName: "Rakesh",
      shopName: "Rakesh Press Wala",
      workers: [
        { name: "Raju", payType: "daily", ratePaise: 60000, openingBalancePaise: 150000 },
        { name: "Sunita", payType: "monthly", ratePaise: 1200000 },
        { name: "Mohan", payType: "daily", ratePaise: 50000 },
      ],
    }),
  });
  expect(res.statusCode).toBe(201);
  const workers = res.json().workers as { id: string; name: string }[];
  const id = (name: string) => workers.find((w) => w.name === name)?.id as string;
  return { ...ctx, id };
}

describe("setup", () => {
  it("starts empty without demo seed and reports not set up", async () => {
    const { app } = await testApp();
    expect((await app.inject("/api/business")).json()).toEqual({
      business: null,
      setupComplete: false,
    });
  });

  it("creates the business, workers, rates and opening balances", async () => {
    const { app, id } = await setupShop();
    const ws = (await app.inject("/api/workers")).json().workers;
    expect(ws).toHaveLength(3);
    expect(ws[0]).toMatchObject({
      name: "Raju",
      currentRate: { payType: "daily", amountPaise: 60000 },
      weeklyOff: 0,
    });
    expect(ws[0].shareToken).toMatch(/^[\w-]{16}$/);
    const ledger = (await app.inject(`/api/workers/${id("Raju")}/ledger?today=${TODAY}`)).json();
    expect(ledger.statement.carryInPaise + ledger.statement.advancesThisMonthPaise).toBe(150000);
  });

  it("rejects a second setup and invalid input", async () => {
    const { app } = await setupShop();
    const again = await app.inject({
      method: "POST",
      url: "/api/business/setup",
      ...json({ ownerName: "X", workers: [{ name: "A", payType: "daily", ratePaise: 1 }] }),
    });
    expect(again.statusCode).toBe(409);
    const { app: fresh } = await testApp();
    const bad = await fresh.inject({
      method: "POST",
      url: "/api/business/setup",
      ...json({ ownerName: "", workers: [] }),
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe("invalid_request");
  });
});

describe("speak → interpret → confirm → save → statement", () => {
  it("runs the demo sentence end to end", async () => {
    const { app, id } = await setupShop();
    const interp = await app.inject({
      method: "POST",
      url: "/api/interpret",
      ...json({
        transcript: "Raju half day tha, Sunita ko 500 advance diya, Mohan Sunday ko bhi aaya",
        today: TODAY,
      }),
    });
    expect(interp.statusCode).toBe(200);
    const body = interp.json();
    expect(body.utteranceId).toBeTruthy();
    expect(body.interpretation.interpreter).toBe("rules");
    const drafts = body.interpretation.entries as {
      workerId: string;
      type: string;
      date: string;
      amountPaise: number | null;
    }[];
    expect(drafts.map((d) => [d.workerId, d.type])).toEqual([
      [id("Raju"), "half_day"],
      [id("Sunita"), "advance"],
      [id("Mohan"), "extra_day"],
    ]);

    const save = () =>
      app.inject({
        method: "POST",
        url: "/api/entries/batch",
        ...json({
          utteranceId: body.utteranceId,
          transcript: "demo",
          source: "voice",
          today: TODAY,
          entries: drafts,
        }),
      });
    const first = await save();
    expect(first.statusCode).toBe(201);
    expect(first.json().entries).toHaveLength(3);
    // retrying the same utterance never double-writes
    const second = await save();
    expect(second.json().entries.map((e: { id: string }) => e.id)).toEqual(
      first.json().entries.map((e: { id: string }) => e.id),
    );

    const ledger = (await app.inject(`/api/workers/${id("Raju")}/ledger?today=${TODAY}`)).json();
    expect(ledger.statement.days.halfDay).toBe(1);
    expect(ledger.statement.grossPaise).toBe(30000);
    expect(ledger.explanation.speech).toContain("Raju");
    expect((await app.inject("/api/stats")).json()).toMatchObject({ total: 1, saved: 1 });
  });

  it("answers a pay question with statements", async () => {
    const { app, id } = await setupShop();
    const res = (
      await app.inject({
        method: "POST",
        url: "/api/interpret",
        ...json({ transcript: "Raju ka is mahine kitna bana", today: TODAY }),
      })
    ).json();
    expect(res.interpretation.intent).toBe("query");
    expect(res.answers).toHaveLength(1);
    expect(res.answers[0].workerId).toBe(id("Raju"));
    expect(res.answers[0].explanation.speech).toContain("Raju");
  });

  it("warns when a day is already marked differently", async () => {
    const { app, id } = await setupShop();
    await app.inject({
      method: "POST",
      url: "/api/entries/batch",
      ...json({ today: TODAY, entries: [{ workerId: id("Raju"), type: "present", date: TODAY }] }),
    });
    const res = (
      await app.inject({
        method: "POST",
        url: "/api/interpret",
        ...json({ transcript: "Raju half day tha", today: TODAY }),
      })
    ).json();
    expect(res.warnings).toEqual([
      {
        entryKey: res.interpretation.entries[0].key,
        kind: "attendance_exists",
        previousType: "present",
      },
    ]);
    // saving supersedes the earlier mark: only the half day counts
    await app.inject({
      method: "POST",
      url: "/api/entries/batch",
      ...json({ today: TODAY, entries: [{ workerId: id("Raju"), type: "half_day", date: TODAY }] }),
    });
    const ledger = (await app.inject(`/api/workers/${id("Raju")}/ledger?today=${TODAY}`)).json();
    expect(ledger.statement.days).toMatchObject({ present: 0, halfDay: 1 });
    expect(ledger.entries[0].history).toHaveLength(1);
  });

  it("flags a duplicate advance said twice within minutes", async () => {
    const { app, id } = await setupShop();
    await app.inject({
      method: "POST",
      url: "/api/entries/batch",
      ...json({
        today: TODAY,
        entries: [{ workerId: id("Sunita"), type: "advance", date: TODAY, amountPaise: 50000 }],
      }),
    });
    const res = (
      await app.inject({
        method: "POST",
        url: "/api/interpret",
        ...json({ transcript: "Sunita ko 500 advance diya", today: TODAY }),
      })
    ).json();
    expect(res.warnings[0]?.kind).toBe("duplicate_money");
  });
});

describe("summary", () => {
  it("shows today's mark and money owed for each worker", async () => {
    const { app, id } = await setupShop();
    await app.inject({
      method: "POST",
      url: "/api/entries/batch",
      ...json({ today: TODAY, entries: [{ workerId: id("Raju"), type: "present", date: TODAY }] }),
    });
    const s = (await app.inject(`/api/summary?today=${TODAY}`)).json();
    expect(s.today).toBe(TODAY);
    expect(
      s.workers.map((w: { name: string; todayMark: string | null }) => [w.name, w.todayMark]),
    ).toEqual([
      ["Raju", "present"],
      ["Sunita", null],
      ["Mohan", null],
    ]);
    // Raju: one day ₹600, opening advance ₹1,500 → capped at 50% → ₹300 recovered → ₹300 net
    expect(s.workers[0].netPaise).toBe(30000);
  });
});

describe("ledger rules on save", () => {
  it("refuses future dates, unknown workers and money without an amount", async () => {
    const { app, id } = await setupShop();
    const post = (entries: unknown[]) =>
      app.inject({ method: "POST", url: "/api/entries/batch", ...json({ today: TODAY, entries }) });
    expect(
      (await post([{ workerId: id("Raju"), type: "present", date: "2026-11-29" }])).json().error,
    ).toBe("future_date");
    expect((await post([{ workerId: "nope", type: "present", date: TODAY }])).json().error).toBe(
      "unknown_worker",
    );
    expect(
      (await post([{ workerId: id("Raju"), type: "advance", date: TODAY }])).json().error,
    ).toBe("missing_amount");
  });

  it("corrects and voids entries without deleting history", async () => {
    const { app, id } = await setupShop();
    const saved = (
      await app.inject({
        method: "POST",
        url: "/api/entries/batch",
        ...json({
          today: TODAY,
          entries: [{ workerId: id("Sunita"), type: "advance", date: TODAY, amountPaise: 50000 }],
        }),
      })
    ).json().entries[0];
    const fixed = await app.inject({
      method: "POST",
      url: `/api/entries/${saved.id}/correct`,
      ...json({ amountPaise: 40000, today: TODAY }),
    });
    expect(fixed.statusCode).toBe(201);
    let ledger = (await app.inject(`/api/workers/${id("Sunita")}/ledger?today=${TODAY}`)).json();
    expect(ledger.statement.advancesThisMonthPaise).toBe(40000);
    expect(ledger.entries[0].history[0].amountPaise).toBe(50000);

    await app.inject({ method: "POST", url: `/api/entries/${fixed.json().entry.id}/void` });
    ledger = (await app.inject(`/api/workers/${id("Sunita")}/ledger?today=${TODAY}`)).json();
    expect(ledger.statement.advancesThisMonthPaise).toBe(0);
    expect(
      (await app.inject({ method: "POST", url: "/api/entries/missing/void" })).statusCode,
    ).toBe(404);
  });
});

describe("workers", () => {
  it("adds a worker mid-conversation and changes a rate from a date", async () => {
    const { app, id } = await setupShop();
    const created = await app.inject({
      method: "POST",
      url: "/api/workers",
      ...json({ name: "Sonu", payType: "daily", ratePaise: 50000, today: TODAY }),
    });
    expect(created.statusCode).toBe(201);
    const rate = await app.inject({
      method: "POST",
      url: `/api/workers/${id("Raju")}/rates`,
      ...json({ payType: "daily", amountPaise: 65000, effectiveFrom: "2026-12-01" }),
    });
    expect(rate.json().worker.rates).toHaveLength(2);
    const off = await app.inject({
      method: "PATCH",
      url: `/api/workers/${id("Mohan")}`,
      ...json({ active: false, leftOn: TODAY }),
    });
    expect(off.json().worker.active).toBe(false);
    expect(
      (await app.inject("/api/workers")).json().workers.map((w: { name: string }) => w.name),
    ).toEqual(["Raju", "Sunita", "Sonu"]);
  });

  it("serves the worker's public statement by share token only", async () => {
    const { app } = await setupShop();
    const raju = (await app.inject("/api/workers")).json().workers[0];
    const pub = await app.inject(`/api/s/${raju.shareToken}?today=${TODAY}`);
    expect(pub.statusCode).toBe(200);
    expect(pub.json()).toMatchObject({ worker: { name: "Raju" }, shop: "Rakesh Press Wala" });
    expect(pub.json().worker.shareToken).toBeUndefined();
    expect((await app.inject("/api/s/wrong-token")).statusCode).toBe(404);
  });
});

describe("demo mode", () => {
  it("seeds a working shop and can reset to empty or demo", async () => {
    const { app } = await testApp({ seed: true });
    const ws = (await app.inject("/api/workers")).json().workers;
    expect(ws.map((w: { name: string }) => w.name)).toEqual(["Raju", "Sunita", "Mohan"]);
    const empty = await app.inject({
      method: "POST",
      url: "/api/dev/reset",
      ...json({ mode: "empty" }),
    });
    expect(empty.statusCode).toBe(200);
    expect((await app.inject("/api/business")).json().setupComplete).toBe(false);
    await app.inject({
      method: "POST",
      url: "/api/dev/reset",
      ...json({ mode: "demo", today: TODAY }),
    });
    expect((await app.inject("/api/business")).json().setupComplete).toBe(true);
  });

  it("hides reset outside demo mode", async () => {
    const { app } = await testApp({ env: { DEMO_MODE: "false" } });
    expect(
      (await app.inject({ method: "POST", url: "/api/dev/reset", ...json({ mode: "empty" }) }))
        .statusCode,
    ).toBe(404);
  });
});

describe("LLM fallback", () => {
  const fakeLlm = (result: Interpretation | null): LlmInterpreter & { calls: number } => {
    const f = {
      name: "fake",
      calls: 0,
      async interpret() {
        f.calls++;
        return result;
      },
    };
    return f;
  };

  it("is not called when the rules understood the sentence", async () => {
    const llm = fakeLlm(null);
    const { app } = await testApp({ seed: true, overrides: { llm } });
    await app.inject({
      method: "POST",
      url: "/api/interpret",
      ...json({ transcript: "Raju aaya", today: TODAY }),
    });
    expect(llm.calls).toBe(0);
  });

  it("is asked when the rules are unsure, and its answer is used if it found more", async () => {
    const { deps } = await testApp({ seed: true });
    const raju = deps.store.listWorkers()[0] as { id: string };
    const llm = fakeLlm({
      intent: "entries",
      entries: [
        {
          key: "l0",
          workerId: raju.id,
          workerText: "raju",
          candidates: [raju.id],
          type: "present",
          date: TODAY,
          amountPaise: null,
          confidence: { worker: 0.8, type: 0.8, amount: 1 },
        },
      ],
      questions: [],
      queryWorkerIds: [],
      score: 0.8,
      unparsed: [],
      interpreter: "llm",
    });
    const { app: app2 } = await testApp({ seed: true, overrides: { llm, store: deps.store } });
    const res = (
      await app2.inject({
        method: "POST",
        url: "/api/interpret",
        ...json({ transcript: "woh lamba wala ladka aaj time pe pahuncha", today: TODAY }),
      })
    ).json();
    expect(llm.calls).toBe(1);
    expect(res.interpretation.interpreter).toBe("llm");
  });

  it("falls back to the rules when the LLM fails", async () => {
    const llm = fakeLlm(null);
    const { app } = await testApp({ seed: true, overrides: { llm } });
    const res = (
      await app.inject({
        method: "POST",
        url: "/api/interpret",
        ...json({ transcript: "chai peeni hai", today: TODAY }),
      })
    ).json();
    expect(llm.calls).toBe(1);
    expect(res.interpretation).toMatchObject({ intent: "unknown", interpreter: "rules" });
  });
});

describe("speech endpoints without keys", () => {
  it("say key not set instead of failing", async () => {
    const { app } = await testApp();
    const stt = await app.inject({
      method: "POST",
      url: "/api/stt",
      payload: Buffer.alloc(200),
      headers: { "content-type": "audio/webm" },
    });
    expect(stt.statusCode).toBe(501);
    expect(stt.json().error).toBe("key_not_set");
    const tts = await app.inject({ method: "POST", url: "/api/tts", ...json({ text: "नमस्ते" }) });
    expect(tts.statusCode).toBe(501);
  });

  it("proxy to the provider when configured", async () => {
    const { app } = await testApp({
      overrides: {
        stt: {
          name: "fake",
          transcribe: async () => ({ transcript: "राजू आया", languageCode: "hi-IN" }),
        },
        tts: {
          name: "fake",
          synthesize: async () => ({ audio: Buffer.from("ID3"), mimeType: "audio/mpeg" }),
        },
      },
    });
    const stt = await app.inject({
      method: "POST",
      url: "/api/stt?lang=mai-IN",
      payload: Buffer.alloc(200),
      headers: { "content-type": "audio/webm" },
    });
    expect(stt.json()).toEqual({ transcript: "राजू आया", languageCode: "hi-IN" });
    const tts = await app.inject({ method: "POST", url: "/api/tts", ...json({ text: "नमस्ते" }) });
    expect(tts.headers["content-type"]).toBe("audio/mpeg");
  });
});
