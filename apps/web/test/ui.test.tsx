import { interpret, startTurn } from "@hk/domain";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmSheet } from "../src/features/confirm/ConfirmSheet";
import { MicBar } from "../src/ui/MicBar";
import { VoiceProvider } from "../src/voice/VoiceProvider";
import { CAPS, FakeEngine, fakeSpeaker } from "./fakes";

const wrap = (ui: React.ReactNode, engine = new FakeEngine()) =>
  render(
    <VoiceProvider caps={CAPS} engine={engine} speaker={fakeSpeaker()}>
      {ui}
    </VoiceProvider>,
  );

describe("MicBar", () => {
  it("sends typed text", async () => {
    const onSubmit = vi.fn();
    wrap(<MicBar lang="hi" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("या यहाँ लिखिए…"), "Raju aaya{enter}");
    expect(onSubmit).toHaveBeenCalledWith(["Raju aaya"], "text");
  });

  it("sends spoken alternates from the mic", async () => {
    const engine = new FakeEngine();
    const onSubmit = vi.fn();
    wrap(<MicBar lang="hi" onSubmit={onSubmit} />, engine);
    fireEvent.pointerDown(screen.getByLabelText("दबाकर बोलिए"));
    expect(screen.getByText("सुन रहे हैं…")).toBeInTheDocument();
    act(() => engine.say("राजू आया", "राजू आय"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(["राजू आया", "राजू आय"], "voice"));
  });

  it("gives the mic back after each answer, for the next question", async () => {
    const engine = new FakeEngine();
    let finish = () => {};
    const onSubmit = vi.fn(() => new Promise<void>((r) => (finish = r)));
    wrap(<MicBar lang="hi" onSubmit={onSubmit} />, engine);
    const mic = screen.getByLabelText("दबाकर बोलिए");
    fireEvent.pointerDown(mic);
    act(() => engine.say("अनिमेष सिंह"));
    await waitFor(() => expect(mic).toBeDisabled()); // thinking
    await act(async () => finish());
    await waitFor(() => expect(mic).toBeEnabled());
    fireEvent.pointerDown(mic);
    expect(screen.getByText("सुन रहे हैं…")).toBeInTheDocument();
  });

  it("explains a blocked mic and moves typing first", () => {
    const engine = new FakeEngine();
    wrap(<MicBar lang="hi" onSubmit={vi.fn()} />, engine);
    fireEvent.pointerDown(screen.getByLabelText("दबाकर बोलिए"));
    act(() => engine.fail("not-allowed"));
    expect(screen.getByText("माइक बंद है — लिखकर भी चलेगा")).toBeInTheDocument();
  });

  it("switches to typing after two silent attempts", () => {
    const engine = new FakeEngine();
    const { container } = wrap(<MicBar lang="hi" onSubmit={vi.fn()} />, engine);
    const mic = screen.getByLabelText("दबाकर बोलिए");
    for (let i = 0; i < 2; i++) {
      fireEvent.pointerDown(mic);
      act(() => engine.say());
    }
    expect(container.querySelector(".flex-row-reverse")).not.toBeNull();
  });
});

describe("ConfirmSheet", () => {
  const workers = [
    {
      id: "raju",
      name: "Raju",
      nicknames: [],
      weeklyOff: 0,
      shareToken: "t",
      currentRate: null,
      todayMark: null,
      netPaise: 0,
      grossPaise: 0,
    },
    {
      id: "sunita",
      name: "Sunita",
      nicknames: [],
      weeklyOff: 0,
      shareToken: "t2",
      currentRate: null,
      todayMark: null,
      netPaise: 0,
      grossPaise: 0,
    },
  ];
  const ctx = { workers, today: "2026-11-28" };
  const props = (text: string) => ({
    turn: startTurn(interpret(text, ctx)),
    workers,
    warnings: [],
    today: "2026-11-28",
    lang: "hi" as const,
    fromAi: false,
    busy: false,
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    onPatch: vi.fn(),
    onRemove: vi.fn(),
    onAnswer: vi.fn(),
  });

  it("shows one editable card per entry and saves", async () => {
    const p = props("Raju half day tha, Sunita ko 500 advance diya");
    wrap(<ConfirmSheet {...p} />);
    expect(screen.getByText("Raju")).toBeInTheDocument();
    expect(screen.getByDisplayValue("500")).toBeInTheDocument();
    await userEvent.click(screen.getByText("हाँ, लिख दो"));
    expect(p.onConfirm).toHaveBeenCalled();
  });

  it("asks the open question with tap answers, and blocks saving until answered", async () => {
    const p = props("Sunita ko 500 diya");
    wrap(<ConfirmSheet {...p} />);
    expect(screen.getByText("Sunita को 500 रुपये एडवांस था या तनख्वाह?")).toBeInTheDocument();
    expect(screen.getByText("हाँ, लिख दो")).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "एडवांस" }));
    expect(p.onAnswer).toHaveBeenCalledWith("advance");
  });

  it("edits an amount by typing", () => {
    const p = props("Sunita ko 500 advance diya");
    wrap(<ConfirmSheet {...p} />);
    fireEvent.change(screen.getByLabelText("amount"), { target: { value: "400" } });
    expect(p.onPatch).toHaveBeenCalledWith(expect.any(String), { amountPaise: 40000 });
  });
});
