import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { localToday } from "../src/lib/today";
import { CAPS, FakeEngine, fakeSpeaker, mockServer } from "./fakes";

const TODAY = localToday();
const W = (id: string, name: string) => ({
  id,
  name,
  nicknames: [],
  weeklyOff: 0,
  shareToken: `tok-${id}`,
  currentRate: { payType: "daily", amountPaise: 60000, effectiveFrom: TODAY },
  todayMark: null,
  netPaise: 0,
  grossPaise: 0,
});

beforeEach(() => {
  window.history.pushState({}, "", "/");
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("home: speak, confirm, save", () => {
  it("interprets a sentence, reads it back, and saves on 'haan'", async () => {
    const { calls } = mockServer({
      "GET /api/capabilities": () => CAPS,
      "GET /api/business": () => ({
        business: { shopName: "Rakesh Press Wala" },
        setupComplete: true,
      }),
      "GET /api/summary": () => ({
        today: TODAY,
        business: { shopName: "Rakesh Press Wala" },
        workers: [W("raju", "Raju"), W("sunita", "Sunita")],
      }),
      "POST /api/interpret": () => ({
        utteranceId: "u1",
        today: TODAY,
        warnings: [],
        answers: [],
        interpretation: {
          intent: "entries",
          interpreter: "rules",
          score: 1,
          unparsed: [],
          queryWorkerIds: [],
          questions: [],
          entries: [
            {
              key: "d0",
              workerId: "raju",
              workerText: "raju",
              candidates: ["raju"],
              type: "half_day",
              date: TODAY,
              amountPaise: null,
              confidence: { worker: 1, type: 1, amount: 1 },
            },
            {
              key: "d1",
              workerId: "sunita",
              workerText: "sunita",
              candidates: ["sunita"],
              type: "advance",
              date: TODAY,
              amountPaise: 50000,
              confidence: { worker: 1, type: 1, amount: 1 },
            },
          ],
        },
      }),
      "POST /api/entries/batch": () => ({ __status: 201, entries: [{}, {}] }),
    });
    const engine = new FakeEngine();
    const speaker = fakeSpeaker();
    render(<App engine={engine} speaker={speaker} />);
    await screen.findByText("Rakesh Press Wala");

    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByLabelText("दबाकर बोलिए") });
    act(() => engine.say("Raju half day tha, Sunita ko 500 advance diya"));
    await screen.findByText("हाँ, लिख दो");
    await waitFor(() =>
      expect(speaker.said.at(-1)).toBe("Raju — हाफ डे। Sunita — 500 रुपये एडवांस। ठीक है?"),
    );

    // a correction by voice is handled on the device, no server call
    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByLabelText("दबाकर बोलिए") });
    act(() => engine.say("nahi 400 tha"));
    await waitFor(() => expect(screen.getByDisplayValue("400")).toBeInTheDocument());

    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByLabelText("दबाकर बोलिए") });
    act(() => engine.say("haan"));
    await waitFor(() => expect(calls.some((c) => c.path === "/api/entries/batch")).toBe(true));
    const batch = calls.find((c) => c.path === "/api/entries/batch")?.body as {
      utteranceId: string;
      edited: boolean;
      entries: { amountPaise: number | null }[];
    };
    expect(batch.utteranceId).toBe("u1");
    expect(batch.edited).toBe(true);
    expect(batch.entries[1]?.amountPaise).toBe(40000);
    await waitFor(() => expect(speaker.said.at(-1)).toBe("2 एंट्रीज़ लिख दी।"));
  });

  it("answers 'kitna bana?' with the statement", async () => {
    mockServer({
      "GET /api/capabilities": () => CAPS,
      "GET /api/business": () => ({ business: {}, setupComplete: true }),
      "GET /api/summary": () => ({ today: TODAY, business: {}, workers: [W("raju", "Raju")] }),
      "POST /api/interpret": () => ({
        utteranceId: "u2",
        today: TODAY,
        warnings: [],
        interpretation: {
          intent: "query",
          interpreter: "rules",
          score: 1,
          unparsed: [],
          queryWorkerIds: ["raju"],
          questions: [],
          entries: [],
        },
        answers: [
          {
            workerId: "raju",
            statement: { netPaise: 1060000 },
            entries: [],
            explanation: {
              title: "Raju — नवंबर",
              lines: [{ label: "देना है", amountPaise: 1060000, sign: "=" }],
              speech: "आपको 10,600 रुपये मिलने हैं।",
              notes: [],
            },
          },
        ],
      }),
    });
    const speaker = fakeSpeaker();
    render(<App engine={new FakeEngine()} speaker={speaker} />);
    await userEvent.type(
      await screen.findByLabelText("या यहाँ लिखिए…"),
      "Raju ka kitna bana{enter}",
    );
    await screen.findByText("Raju — नवंबर");
    expect(speaker.said.at(-1)).toBe("आपको 10,600 रुपये मिलने हैं।");
  });
});

describe("first launch: setup by typing (same path as voice)", () => {
  it("walks the conversation and posts the setup", async () => {
    let setupDone = false;
    const { calls } = mockServer({
      "GET /api/capabilities": () => CAPS,
      "GET /api/business": () => ({ business: null, setupComplete: setupDone }),
      "POST /api/business/setup": () => {
        setupDone = true;
        return { __status: 201, business: {}, workers: [] };
      },
      "GET /api/summary": () => ({ today: TODAY, business: {}, workers: [] }),
    });
    const speaker = fakeSpeaker();
    render(<App engine={new FakeEngine()} speaker={speaker} />);
    await userEvent.click(await screen.findByText("हिंदी"));
    expect(speaker.said.at(-1)).toBe("नमस्ते! अपना नाम और दुकान का नाम बताइए।");

    const input = () => screen.getByLabelText("या यहाँ लिखिए…");
    for (const reply of [
      "Main Rakesh, Rakesh Press Wala",
      "Raju 600 roz, Sunita 12 hazaar mahina",
      "bas",
      "Raju ka dedh hazaar",
      "haan",
      "haan",
    ]) {
      await userEvent.type(input(), `${reply}{enter}`);
    }
    await waitFor(() => expect(calls.some((c) => c.path === "/api/business/setup")).toBe(true));
    const body = calls.find((c) => c.path === "/api/business/setup")?.body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      ownerName: "Rakesh",
      shopName: "Rakesh Press Wala",
      weeklyOff: 0,
      deductionCapPct: 50,
      workers: [
        { name: "Raju", payType: "daily", ratePaise: 60000, openingBalancePaise: 150000 },
        { name: "Sunita", payType: "monthly", ratePaise: 1200000, openingBalancePaise: 0 },
      ],
    });
  });
});

describe("worker statement page", () => {
  it("plays the pay explanation for the worker", async () => {
    window.history.pushState({}, "", "/s/abc");
    mockServer({
      "GET /api/capabilities": () => CAPS,
      "GET /api/s/abc": () => ({
        worker: { name: "Raju", language: "hi" },
        shop: "Rakesh Press Wala",
        statement: {},
        entries: [],
        explanation: {
          title: "Raju — नवंबर",
          lines: [{ label: "देना है", amountPaise: 1060000, sign: "=" }],
          speech: "राजू, नवंबर का हिसाब।",
          notes: [],
        },
      }),
    });
    const speaker = fakeSpeaker();
    render(<App engine={new FakeEngine()} speaker={speaker} />);
    await userEvent.click(await screen.findByText(/अपनी तनख्वाह सुनिए/));
    expect(speaker.said).toContain("राजू, नवंबर का हिसाब।");
  });

  it("shows a clear message for a wrong link", async () => {
    window.history.pushState({}, "", "/s/nope");
    mockServer({ "GET /api/capabilities": () => CAPS });
    render(<App engine={new FakeEngine()} speaker={fakeSpeaker()} />);
    expect(await screen.findByText(/ये लिंक सही नहीं है/)).toBeInTheDocument();
  });
});
