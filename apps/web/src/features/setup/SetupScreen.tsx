import {
  DELHI_MIN_DAILY_WAGE_PAISE,
  initialSetup,
  PROMPTS,
  type SetupState,
  setupPrompt,
  setupReply,
  type WorkerDraft,
} from "@hk/domain";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../api/client";
import { type Lang, useT } from "../../i18n";
import { localToday } from "../../lib/today";
import { SpeakerIcon } from "../../ui/bits";
import { MicBar } from "../../ui/MicBar";
import { useLang } from "../../useLang";
import { useVoice } from "../../voice/VoiceProvider";

const STEP_INDEX: Record<SetupState["step"], number> = {
  owner: 0,
  workers: 1,
  worker_gaps: 1,
  dues: 2,
  rules: 3,
  review: 4,
  done: 4,
};
const DAYS_HI = ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * First launch. Every step can be answered by voice or by typing in the same bar,
 * and every answer fills a visible, editable card.
 */
export function SetupScreen() {
  const { lang, setLang } = useLang();
  const [started, setStarted] = useState(false);
  const [state, setState] = useState<SetupState>(() => initialSetup(lang));
  const [line, setLine] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const { say } = useVoice();
  const qc = useQueryClient();
  const t = useT();

  const speak = (text: string, l: Lang = state.lang) => {
    setLine(text);
    void say(text, l);
  };

  const begin = (l: Lang) => {
    setLang(l);
    const s = initialSetup(l);
    setState(s);
    setStarted(true);
    speak(setupPrompt(s), l);
  };

  const finish = async (s: SetupState) => {
    setSaving(true);
    setError(undefined);
    try {
      await api.setup({
        ownerName: s.ownerName,
        shopName: s.shopName,
        language: s.lang,
        weeklyOff: s.rules.weeklyOff,
        deductionCapPct: s.rules.deductionCapPct,
        workers: s.workers
          .filter((w) => w.ratePaise && w.payType)
          .map((w) => ({
            name: w.name,
            payType: w.payType as "daily" | "monthly",
            ratePaise: w.ratePaise as number,
            openingBalancePaise: s.dues.find((d) => d.workerKey === w.key)?.amountPaise ?? 0,
          })),
      });
      speak(PROMPTS[s.lang].setupDone);
      await qc.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const onHeard = (alts: string[]) => {
    const out = setupReply(state, alts[0] ?? "", localToday());
    setState(out.state);
    speak(
      out.retry
        ? `${lang === "hi" ? "फिर से बोलिए।" : "Please say that again."} ${out.say}`
        : out.say,
    );
    if (out.state.step === "done") void finish(out.state);
  };

  const patchWorker = (key: string, patch: Partial<WorkerDraft>) =>
    setState((s) => ({
      ...s,
      workers: s.workers.map((w) =>
        w.key === key ? { ...w, ...patch, payTypeGuessed: false } : w,
      ),
    }));

  const ready =
    Boolean(state.ownerName.trim()) &&
    state.workers.length > 0 &&
    state.workers.every((w) => w.name.trim() && w.ratePaise && w.payType);

  if (!started) {
    return (
      <main className="flex min-h-full flex-col items-center justify-center gap-6 p-6 text-center">
        <h1 className="font-bold text-4xl text-brand-ink">हाज़िरी खाता</h1>
        <p className="text-lg text-slate-600">
          बोलकर हाज़िरी और तनख्वाह का हिसाब · Attendance and wages, by voice
        </p>
        <div className="flex w-full max-w-xs flex-col gap-3">
          <button
            type="button"
            onClick={() => begin("hi")}
            className="rounded-2xl bg-brand py-4 font-semibold text-white text-xl"
          >
            हिंदी
          </button>
          <button
            type="button"
            onClick={() => begin("en")}
            className="rounded-2xl border border-slate-300 bg-white py-4 font-semibold text-xl"
          >
            English
          </button>
          <p className="text-slate-500 text-sm">मैथिली · मगही — जल्द आ रहा है (coming soon)</p>
        </div>
      </main>
    );
  }

  const step = STEP_INDEX[state.step];
  const days = state.lang === "hi" ? DAYS_HI : DAYS_EN;

  return (
    <div className="flex min-h-full flex-col">
      <header className="px-4 pt-4">
        <h1 className="font-bold text-2xl text-brand-ink">{t.setupTitle}</h1>
        <ol className="mt-2 flex gap-1" aria-label="steps">
          {t.setupSteps.map((label, i) => (
            <li
              key={label}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-slate-200"}`}
              title={label}
            />
          ))}
        </ol>
      </header>

      <main className="flex-1 space-y-3 p-4">
        <div
          className="flex items-start gap-2 rounded-2xl bg-brand/10 p-3 text-brand-ink"
          aria-live="polite"
        >
          <button
            type="button"
            aria-label={t.listen}
            onClick={() => void say(line, state.lang)}
            className="mt-0.5 shrink-0"
          >
            <SpeakerIcon className="h-5 w-5" />
          </button>
          <p className="font-medium">{line}</p>
        </div>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-700">
            {state.lang === "hi" ? "आप (मालिक)" : "You (owner)"}
          </h2>
          <label className="block">
            <span className="text-slate-500 text-sm">
              {state.lang === "hi" ? "आपका नाम" : "Your name"}
            </span>
            <input
              value={state.ownerName}
              onChange={(e) => setState((s) => ({ ...s, ownerName: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="text-slate-500 text-sm">
              {state.lang === "hi" ? "दुकान / काम का नाम" : "Shop / business name"}
            </span>
            <input
              value={state.shopName}
              onChange={(e) => setState((s) => ({ ...s, shopName: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
        </section>

        {state.workers.length > 0 && (
          <h2 className="px-1 pt-1 font-semibold text-slate-700">
            {state.lang === "hi" ? "आपके वर्कर" : "Your workers"}
          </h2>
        )}
        {state.workers.map((w) => {
          const due = state.dues.find((d) => d.workerKey === w.key)?.amountPaise ?? 0;
          const lowWage =
            w.payType === "daily" &&
            w.ratePaise !== null &&
            w.ratePaise < DELHI_MIN_DAILY_WAGE_PAISE;
          return (
            <section
              key={w.key}
              aria-label={w.name}
              className={`rounded-2xl border bg-white p-4 ${w.ratePaise === null ? "border-amber-400" : "border-slate-200"}`}
            >
              <div className="flex gap-2">
                <input
                  aria-label={t.name}
                  value={w.name}
                  onChange={(e) => patchWorker(w.key, { name: e.target.value })}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 font-semibold"
                />
                <button
                  type="button"
                  aria-label={`${t.remove} ${w.name}`}
                  onClick={() =>
                    setState((s) => ({ ...s, workers: s.workers.filter((x) => x.key !== w.key) }))
                  }
                  className="px-2 text-slate-500"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-slate-500">₹</span>
                <input
                  aria-label={t.rate}
                  inputMode="numeric"
                  value={w.ratePaise === null ? "" : String(w.ratePaise / 100)}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/[^\d]/g, ""));
                    patchWorker(w.key, {
                      ratePaise: n > 0 ? n * 100 : null,
                      payType: w.payType ?? (n >= 3000 ? "monthly" : "daily"),
                    });
                  }}
                  className="w-28 rounded-lg border border-slate-300 px-2 py-2 tabular-nums"
                />
                <select
                  aria-label="pay type"
                  value={w.payType ?? ""}
                  onChange={(e) =>
                    patchWorker(w.key, { payType: e.target.value as "daily" | "monthly" })
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2 py-2"
                >
                  <option value="" disabled>
                    ?
                  </option>
                  <option value="daily">{t.daily}</option>
                  <option value="monthly">{t.monthly}</option>
                </select>
              </div>
              {w.payTypeGuessed && <p className="mt-1 text-amber-700 text-xs">{t.guessed}</p>}
              {lowWage && (
                <p className="mt-1 text-amber-700 text-xs">
                  {PROMPTS[state.lang].belowMinWage(`₹${DELHI_MIN_DAILY_WAGE_PAISE / 100}`)}
                </p>
              )}
              {step >= 2 && (
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <span className="text-slate-500">{t.marks.opening_balance} ₹</span>
                  <input
                    inputMode="numeric"
                    aria-label={`${t.marks.opening_balance} ${w.name}`}
                    value={due ? String(due / 100) : ""}
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(/[^\d]/g, ""));
                      setState((s) => ({
                        ...s,
                        dues: [
                          ...s.dues.filter((d) => d.workerKey !== w.key),
                          ...(n > 0 ? [{ workerKey: w.key, amountPaise: n * 100 }] : []),
                        ],
                      }));
                    }}
                    className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 tabular-nums"
                  />
                </label>
              )}
            </section>
          );
        })}

        {step >= 1 && (
          <button
            type="button"
            onClick={() =>
              setState((s) => ({
                ...s,
                workers: [
                  ...s.workers,
                  {
                    key: `manual-${Date.now()}`,
                    name: "",
                    payType: "daily",
                    ratePaise: null,
                    payTypeGuessed: false,
                  },
                ],
              }))
            }
            className="w-full rounded-2xl border border-slate-300 border-dashed py-3 font-medium text-slate-600"
          >
            + {t.addWorker}
          </button>
        )}

        {step >= 3 && (
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <label className="flex items-center justify-between gap-2">
              <span>{t.weeklyOff}</span>
              <select
                value={state.rules.weeklyOff ?? ""}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    rules: {
                      ...s.rules,
                      weeklyOff: e.target.value === "" ? null : Number(e.target.value),
                    },
                  }))
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="">{t.none}</option>
                {days.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>
                {state.lang === "hi"
                  ? "एडवांस कटौती आधी कमाई तक (कानून)"
                  : "Cap advance recovery at 50% (law)"}
              </span>
              <input
                type="checkbox"
                checked={state.rules.deductionCapPct !== null}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    rules: { ...s.rules, deductionCapPct: e.target.checked ? 50 : null },
                  }))
                }
                className="h-5 w-5 accent-teal-700"
              />
            </label>
          </section>
        )}

        {error && <p className="text-rose-700">{error}</p>}
        {step >= 1 && (
          <button
            type="button"
            disabled={!ready || saving}
            onClick={() => void finish(state)}
            className="w-full rounded-2xl bg-brand py-3 font-semibold text-lg text-white disabled:opacity-40"
          >
            {t.finish}
          </button>
        )}
      </main>

      <div className="sticky bottom-0">
        <MicBar
          lang={state.lang}
          busy={saving}
          onSubmit={onHeard}
          hint={
            state.step === "owner"
              ? state.lang === "hi"
                ? "जैसे: मैं राकेश, राकेश प्रेस वाला"
                : "e.g. I'm Rakesh, Rakesh Press"
              : undefined
          }
        />
      </div>
    </div>
  );
}
