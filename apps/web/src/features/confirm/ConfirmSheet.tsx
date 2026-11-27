import { type DraftEntry, dateWords, type PendingTurn, questionText } from "@hk/domain";
import type { SummaryWorker, Warning } from "../../api/types";
import { type Lang, useT } from "../../i18n";
import { Chip } from "../../ui/bits";
import { savable } from "../home/useConversation";

const TYPES = ["present", "absent", "half_day", "extra_day", "advance", "wage_paid"] as const;
const isMoney = (t: DraftEntry["type"]) =>
  t === null || t === "advance" || t === "wage_paid" || t === "opening_balance";

interface Props {
  turn: PendingTurn;
  workers: SummaryWorker[];
  warnings: Warning[];
  today: string;
  lang: Lang;
  fromAi: boolean;
  busy: boolean;
  onConfirm(): void;
  onCancel(): void;
  onPatch(key: string, patch: Partial<DraftEntry>): void;
  onRemove(key: string): void;
  onAnswer(text: string): void;
}

/** What we understood, as editable cards, plus the open question. Voice and taps do the same things. */
export function ConfirmSheet(p: Props) {
  const t = useT();
  const name = (id: string) => p.workers.find((w) => w.id === id)?.name ?? id;
  const q = p.turn.questions[0];
  const canSave = Boolean(savable(p.turn));

  return (
    <section
      aria-label="confirm"
      className="rounded-t-3xl border-slate-200 border-t bg-white px-4 pt-4 pb-2 shadow-[0_-8px_30px_rgba(0,0,0,0.08)]"
    >
      {q && (
        <div className="mb-3 rounded-2xl bg-amber-50 p-3 text-amber-900">
          <p className="font-medium">{questionText(q, p.turn.entries, name, p.lang)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {q.kind === "money_type" && (
              <>
                <QuickButton onClick={() => p.onAnswer("advance")}>{t.marks.advance}</QuickButton>
                <QuickButton onClick={() => p.onAnswer("tankhwah")}>
                  {t.marks.wage_paid}
                </QuickButton>
              </>
            )}
            {q.kind === "which_worker" &&
              q.options.map((id) => (
                <QuickButton key={id} onClick={() => p.onAnswer(name(id))}>
                  {name(id)}
                </QuickButton>
              ))}
            {q.kind === "unknown_worker" && (
              <>
                <QuickButton onClick={() => p.onAnswer("haan")}>{t.addWorker}</QuickButton>
                <QuickButton onClick={() => p.onAnswer("hatao")}>{t.remove}</QuickButton>
              </>
            )}
            {q.kind === "amount_choice" &&
              q.options.map((o) => (
                <QuickButton key={o} onClick={() => p.onAnswer(String(Number(o) / 100))}>
                  ₹{Number(o) / 100}
                </QuickButton>
              ))}
          </div>
        </div>
      )}

      <ul className="max-h-[42vh] space-y-2 overflow-y-auto">
        {p.turn.entries.map((e) => {
          const warn = p.warnings.find((w) => w.entryKey === e.key);
          const unsure =
            p.fromAi || Math.min(e.confidence.worker, e.confidence.type, e.confidence.amount) < 0.9;
          return (
            <li
              key={e.key}
              className={`rounded-2xl border p-3 ${unsure ? "border-amber-400 bg-amber-50/40" : "border-slate-200"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-lg">
                    {e.workerId ? name(e.workerId) : e.workerText}
                  </p>
                  <p className="text-slate-500 text-sm">{dateWords(e.date, p.today, p.lang)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => p.onRemove(e.key)}
                  aria-label={`${t.remove} ${e.workerText}`}
                  className="rounded-full px-3 py-1 text-slate-500 text-sm hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`type-${e.key}`}>
                  type
                </label>
                <select
                  id={`type-${e.key}`}
                  value={e.type ?? ""}
                  onChange={(ev) =>
                    p.onPatch(e.key, { type: (ev.target.value || null) as DraftEntry["type"] })
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                >
                  {e.type === null && <option value="">?</option>}
                  {TYPES.map((ty) => (
                    <option key={ty} value={ty}>
                      {t.marks[ty]}
                    </option>
                  ))}
                </select>
                {isMoney(e.type) && (
                  <label className="flex items-center gap-1">
                    <span className="text-slate-500">₹</span>
                    <input
                      inputMode="numeric"
                      aria-label="amount"
                      value={e.amountPaise === null ? "" : String(e.amountPaise / 100)}
                      onChange={(ev) => {
                        const n = Number(ev.target.value.replace(/[^\d.]/g, ""));
                        p.onPatch(e.key, { amountPaise: n > 0 ? Math.round(n * 100) : null });
                      }}
                      className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 tabular-nums"
                    />
                  </label>
                )}
                {e.label && <Chip kind="advance">{e.label}</Chip>}
              </div>
              {warn && (
                <p className="mt-1 text-amber-700 text-sm">
                  {warn.kind === "duplicate_money"
                    ? t.duplicate
                    : t.alreadyMarked(t.marks[warn.previousType as keyof typeof t.marks] ?? "")}
                </p>
              )}
              {p.fromAi && <p className="mt-1 text-amber-700 text-xs">{t.aiRead}</p>}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={p.onCancel}
          className="flex-1 rounded-2xl border border-slate-300 py-3 font-medium"
        >
          {t.cancel}
        </button>
        <button
          type="button"
          disabled={!canSave || p.busy}
          onClick={p.onConfirm}
          className="flex-[2] rounded-2xl bg-brand py-3 font-semibold text-lg text-white disabled:opacity-40"
        >
          {t.save}
        </button>
      </div>
    </section>
  );
}

function QuickButton({ children, onClick }: { children: React.ReactNode; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-amber-400 bg-white px-4 py-1.5 font-medium"
    >
      {children}
    </button>
  );
}
