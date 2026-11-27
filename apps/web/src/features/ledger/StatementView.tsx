import { type EntryWithHistory, formatINR, type StatementExplanation } from "@hk/domain";
import { useT } from "../../i18n";
import { Chip } from "../../ui/bits";

export function StatementLines({ explanation }: { explanation: StatementExplanation }) {
  return (
    <div>
      <ul className="text-base">
        {explanation.lines.map((l) => (
          <li
            key={l.label}
            className={`flex justify-between gap-4 py-1 ${l.sign === "=" ? "border-slate-200 border-t font-semibold" : ""}`}
          >
            <span>{l.label}</span>
            <span className="tabular-nums">
              {l.sign === "-" ? "− " : ""}
              {formatINR(l.amountPaise)}
            </span>
          </li>
        ))}
      </ul>
      {explanation.notes.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-amber-800 text-sm">
          {explanation.notes.map((n) => (
            <li key={n}>• {n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Entry list with corrections visible: old versions struck through, never hidden. */
export function EntryList({
  rows,
  onFix,
  onVoid,
}: {
  rows: EntryWithHistory[];
  onFix?(id: string, type: string, amountPaise?: number): void;
  onVoid?(id: string): void;
}) {
  const t = useT();
  if (!rows.length) return <p className="text-center text-slate-500">—</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map(({ entry, history, inactive }) => (
        <li key={entry.id} className={`py-2 ${inactive ? "opacity-50" : ""}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-12 text-slate-500 text-sm tabular-nums">
                {entry.date.slice(8)}/{entry.date.slice(5, 7)}
              </span>
              <Chip kind={entry.type}>{t.marks[entry.type]}</Chip>
              {entry.amountPaise ? (
                <span className={`tabular-nums ${inactive ? "line-through" : ""}`}>
                  {formatINR(entry.amountPaise)}
                </span>
              ) : null}
              {entry.label && <span className="text-slate-500 text-xs">{entry.label}</span>}
            </div>
            {!inactive && (onFix || onVoid) && (
              <div className="flex gap-1">
                {onFix && entry.amountPaise ? (
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-brand text-sm"
                    onClick={() => {
                      const v = prompt(
                        t.correct,
                        String(entry.amountPaise ? entry.amountPaise / 100 : ""),
                      );
                      const n = Number(v);
                      if (n > 0) onFix(entry.id, entry.type, Math.round(n * 100));
                    }}
                  >
                    {t.correct}
                  </button>
                ) : null}
                {onVoid && (
                  <button
                    type="button"
                    aria-label={t.remove}
                    className="rounded-full px-2 py-1 text-slate-500 text-sm"
                    onClick={() => onVoid(entry.id)}
                  >
                    ✕
                  </button>
                )}
              </div>
            )}
          </div>
          {history.length > 0 && (
            <p className="mt-0.5 ml-14 text-slate-500 text-xs">
              {t.history}:{" "}
              {history.map((h) => (
                <span key={h.id} className="mr-2 line-through">
                  {t.marks[h.type]}
                  {h.amountPaise ? ` ${formatINR(h.amountPaise)}` : ""}
                </span>
              ))}
            </p>
          )}
          {entry.transcript && !inactive && (
            <p className="mt-0.5 ml-14 text-slate-400 text-xs italic">“{entry.transcript}”</p>
          )}
        </li>
      ))}
    </ul>
  );
}
