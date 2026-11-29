import { describe, expect, it } from "vitest";
import { initialSetup, reviewText, type SetupState, setupReply } from "../src/dialog/setup";
import { parseOwner, parseWorkerList } from "../src/interpret/setup";
import { rupees } from "../src/money";

const TODAY = "2026-11-28";
const brief = (text: string) =>
  parseWorkerList(text).map((w) => [
    w.name,
    w.payType,
    w.ratePaise === null ? null : w.ratePaise / 100,
  ]);

describe("parseWorkerList", () => {
  it.each([
    [
      "Raju 600 roz, Sunita 12 hazaar mahina",
      [
        ["Raju", "daily", 600],
        ["Sunita", "monthly", 12000],
      ],
    ],
    [
      "Mere saath Raju hai 600 roz, aur Sunita 12 hazaar mahina",
      [
        ["Raju", "daily", 600],
        ["Sunita", "monthly", 12000],
      ],
    ],
    [
      "mere paas teen log hain Raju 600 roz Sunita 12000 mahina Mohan 500 roz",
      [
        ["Raju", "daily", 600],
        ["Sunita", "monthly", 12000],
        ["Mohan", "daily", 500],
      ],
    ],
    [
      "राजू 600 रोज़, सुनीता 12 हज़ार महीना",
      [
        ["राजू", "daily", 600],
        ["सुनीता", "monthly", 12000],
      ],
    ],
    ["Raju Yadav saadhe paanch sau roz", [["Raju Yadav", "daily", 550]]],
    ["Sonu", [["Sonu", null, null]]],
    [
      "Raju aur Mohan",
      [
        ["Raju", null, null],
        ["Mohan", null, null],
      ],
    ],
  ])("%s", (text, expected) => {
    expect(brief(text)).toEqual(expected);
  });

  it("guesses the pay type from the amount and says so", () => {
    const [a, b] = parseWorkerList("Raju 600, Sunita 12000");
    expect(a).toMatchObject({ payType: "daily", payTypeGuessed: true });
    expect(b).toMatchObject({ payType: "monthly", payTypeGuessed: true });
  });
});

describe("parseOwner", () => {
  it.each([
    ["Main Rakesh, Rakesh Press Wala", "Rakesh", "Rakesh Press Wala"],
    ["mera naam Rakesh hai aur dukaan Rakesh Press", "Rakesh", "Rakesh Press"],
    ["मेरा नाम राकेश है, दुकान राकेश प्रेस", "राकेश", "राकेश प्रेस"],
    ["Rakesh", "Rakesh", ""],
  ])("%s", (text, owner, shop) => {
    expect(parseOwner(text)).toEqual({ ownerName: owner, shopName: shop });
  });
});

describe("setup dialog", () => {
  const run = (replies: string[], s: SetupState = initialSetup("hi")) => {
    let state = s;
    const said: string[] = [];
    for (const r of replies) {
      const out = setupReply(state, r, TODAY);
      state = out.state;
      said.push(out.say);
    }
    return { state, said };
  };

  it("walks the full voice setup from the demo script", () => {
    const { state, said } = run([
      "Main Rakesh, Rakesh Press Wala",
      "Mere saath Raju hai 600 roz, aur Sunita 12 hazaar mahina",
      "bas",
      "Raju ka dedh hazaar",
      "haan",
      "haan",
    ]);
    expect(state.step).toBe("done");
    expect(state.ownerName).toBe("Rakesh");
    expect(state.workers.map((w) => [w.name, w.payType, w.ratePaise])).toEqual([
      ["Raju", "daily", rupees(600)],
      ["Sunita", "monthly", rupees(12000)],
    ]);
    expect(state.dues).toEqual([{ workerKey: state.workers[0]?.key, amountPaise: rupees(1500) }]);
    expect(said.at(-1)).toContain("आज कौन आया");
  });

  it("asks only for what is missing", () => {
    const { state, said } = run(["Rakesh", "aage", "Sonu"]);
    expect(state.step).toBe("worker_gaps");
    expect(said.at(-1)).toContain("Sonu को कितना पैसा");
    const next = setupReply(state, "500 roz", TODAY);
    expect(next.state.workers[0]).toMatchObject({ payType: "daily", ratePaise: rupees(500) });
    expect(next.state.step).toBe("workers");
  });

  it("asks for the shop when only a name was said (mic cut off mid-sentence)", () => {
    const first = setupReply(initialSetup("hi"), "मेरा नाम अनिमेष है", TODAY);
    expect(first.state.step).toBe("owner");
    expect(first.state.ownerName).toBe("अनिमेष");
    expect(first.state.workers).toEqual([]);
    expect(first.say).toContain("दुकान");
    const second = setupReply(first.state, "प्रेस और कार धुलाई", TODAY);
    expect(second.state).toMatchObject({ step: "workers", ownerName: "अनिमेष" });
    expect(second.state.shopName).toContain("प्रेस");
    expect(second.state.workers).toEqual([]);
  });

  it("lets the owner skip the shop name", () => {
    const first = setupReply(initialSetup("en"), "Animesh", TODAY);
    const second = setupReply(first.state, "skip", TODAY);
    expect(second.state).toMatchObject({ step: "workers", ownerName: "Animesh", shopName: "" });
  });

  it("repeats the question when it hears nothing useful", () => {
    const out = setupReply(initialSetup("hi"), "  ", TODAY);
    expect(out.retry).toBe(true);
    expect(out.state.step).toBe("owner");
  });

  it("skips old dues on 'nahi'", () => {
    const { state } = run(["Rakesh", "aage", "Raju 600 roz", "bas", "nahi"]);
    expect(state.step).toBe("rules");
    expect(state.dues).toEqual([]);
  });

  it("lets the owner correct a wage during review", () => {
    const { state } = run([
      "Rakesh",
      "aage",
      "Raju 600 roz, Mohan 500 roz",
      "bas",
      "nahi",
      "haan",
      "nahi, Mohan 550 roz",
    ]);
    expect(state.step).toBe("review");
    expect(state.workers.find((w) => w.name === "Mohan")?.ratePaise).toBe(rupees(550));
    expect(state.workers).toHaveLength(2);
  });

  it("warns when a daily wage is below the Delhi minimum", () => {
    const { said } = run(["Rakesh", "aage", "Raju 400 roz"]);
    expect(said.at(-1)).toContain("कम से कम मज़दूरी");
  });

  it("reads back workers and dues", () => {
    const { state } = run([
      "Rakesh",
      "aage",
      "Raju 600 roz, Sunita 12 hazaar mahina",
      "bas",
      "Raju ka 1500",
    ]);
    expect(reviewText(state)).toBe(
      "Raju, ₹600 रोज़। Sunita, ₹12,000 महीना। पुराना एडवांस: Raju ₹1,500। ठीक है?",
    );
  });
});
