import { formatINR } from "@hk/domain";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../../api/client";
import { useT } from "../../i18n";
import { Chip, Money, SpeakerIcon, Spinner, Toast } from "../../ui/bits";
import { MicBar } from "../../ui/MicBar";
import { useLang } from "../../useLang";
import { useVoice } from "../../voice/VoiceProvider";
import { ConfirmSheet } from "../confirm/ConfirmSheet";
import { useConversation } from "./useConversation";

const DATE_FMT = (d: string, lang: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

export function HomeScreen() {
  const t = useT();
  const { lang } = useLang();
  const { say } = useVoice();
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const workers = summary.data?.workers ?? [];
  const today = summary.data?.today ?? "";
  const convo = useConversation(workers, today, lang);

  if (summary.isLoading) return <Spinner />;
  if (summary.isError) return <p className="p-6 text-center text-rose-700">{t.offline}</p>;

  return (
    <div className="flex min-h-full flex-col">
      <Toast message={convo.toast} onDone={convo.clearToast} />
      <header className="flex items-center justify-between px-4 pt-4 pb-2">
        <div>
          <h1 className="font-bold text-2xl text-brand-ink">
            {summary.data?.business?.shopName || t.appName}
          </h1>
          <p className="text-slate-500">{today && DATE_FMT(today, lang)}</p>
        </div>
        <nav className="flex gap-2">
          <Link
            to="/workers"
            className="rounded-full bg-white px-3 py-2 font-medium text-sm shadow-sm"
          >
            {t.workers}
          </Link>
          <Link
            to="/settings"
            aria-label={t.settings}
            className="rounded-full bg-white px-3 py-2 text-sm shadow-sm"
          >
            ⚙︎
          </Link>
        </nav>
      </header>

      <main className="flex-1 space-y-2 px-4 pb-4">
        <div
          className="flex items-start gap-2 rounded-2xl bg-brand/10 p-3 text-brand-ink"
          aria-live="polite"
        >
          <button
            type="button"
            aria-label={t.listen}
            onClick={() => void say(convo.line, lang)}
            className="mt-0.5 shrink-0"
          >
            <SpeakerIcon className="h-5 w-5" />
          </button>
          <p className="font-medium">{convo.line}</p>
        </div>

        {convo.answers.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            {convo.answers.map((a) => (
              <div key={a.workerId} className="mb-3 last:mb-0">
                <h2 className="font-semibold">{a.explanation.title}</h2>
                <ul className="mt-1 text-sm">
                  {a.explanation.lines.map((l) => (
                    <li
                      key={l.label}
                      className={`flex justify-between py-0.5 ${l.sign === "=" ? "border-slate-200 border-t font-semibold" : ""}`}
                    >
                      <span>{l.label}</span>
                      <span className="tabular-nums">
                        {l.sign === "-" ? "−" : ""}
                        {formatINR(l.amountPaise)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <button type="button" onClick={convo.closeAnswers} className="mt-2 text-brand text-sm">
              {t.back}
            </button>
          </section>
        )}

        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {workers.map((w) => (
            <li key={w.id}>
              <Link
                to={`/workers/${w.id}`}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-lg">{w.name}</p>
                  <p className="text-slate-500 text-sm">
                    {t.owed}: <Money paise={w.netPaise} />
                  </p>
                </div>
                <Chip kind={w.todayMark}>{w.todayMark ? t.marks[w.todayMark] : t.noMark}</Chip>
              </Link>
            </li>
          ))}
        </ul>
      </main>

      <div className="sticky bottom-0 z-10">
        {convo.turn && (
          <ConfirmSheet
            turn={convo.turn}
            workers={workers}
            warnings={convo.warnings}
            today={today}
            lang={lang}
            fromAi={convo.interpreter === "llm"}
            busy={convo.busy}
            onConfirm={() => void convo.confirm()}
            onCancel={convo.discard}
            onPatch={convo.patchEntry}
            onRemove={convo.removeEntry}
            onAnswer={(x) => void convo.answer(x)}
          />
        )}
        <MicBar
          lang={lang}
          busy={convo.busy}
          onSubmit={(alts, source) => void convo.heard(alts, source)}
          hint={
            convo.turn
              ? lang === "hi"
                ? "बोलिए: हाँ / नहीं, 400 था / सुनीता वाला हटाओ"
                : "Say: yes / no, it was 400 / remove Sunita"
              : undefined
          }
        />
      </div>
    </div>
  );
}
