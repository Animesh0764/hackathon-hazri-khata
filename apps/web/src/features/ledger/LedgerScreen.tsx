import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../api/client";
import { useT } from "../../i18n";
import { localToday } from "../../lib/today";
import { Card, SpeakerIcon, Spinner } from "../../ui/bits";
import { useLang } from "../../useLang";
import { useVoice } from "../../voice/VoiceProvider";
import { EntryList, StatementLines } from "./StatementView";

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function LedgerScreen() {
  const { id = "" } = useParams();
  const t = useT();
  const { lang } = useLang();
  const { say } = useVoice();
  const qc = useQueryClient();
  const current = localToday().slice(0, 7);
  const [month, setMonth] = useState(current);
  const q = useQuery({ queryKey: ["ledger", id, month], queryFn: () => api.ledger(id, month) });
  const refresh = () => qc.invalidateQueries();
  const fix = useMutation({
    mutationFn: (p: { id: string; amountPaise: number }) =>
      api.correctEntry(p.id, { amountPaise: p.amountPaise }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (entryId: string) => api.voidEntry(entryId),
    onSuccess: refresh,
  });

  if (q.isLoading) return <Spinner />;
  if (q.isError || !q.data) return <p className="p-6 text-center text-rose-700">{t.error}</p>;
  const d = q.data;

  return (
    <div className="min-h-full">
      <header className="flex items-center gap-3 px-4 pt-4">
        <Link to="/" className="rounded-full bg-white px-3 py-2 text-sm shadow-sm">
          ← {t.home}
        </Link>
        <h1 className="truncate font-bold text-2xl text-brand-ink">{d.worker.name}</h1>
      </header>
      <main className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="rounded-full bg-white px-3 py-1.5 shadow-sm"
          >
            ‹
          </button>
          <span className="font-medium">{d.explanation.title.split("—")[1]?.trim()}</span>
          <button
            type="button"
            disabled={month >= current}
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="rounded-full bg-white px-3 py-1.5 shadow-sm disabled:opacity-30"
          >
            ›
          </button>
        </div>
        <Card>
          <StatementLines explanation={d.explanation} />
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void say(d.explanation.speech, lang)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand py-2.5 font-medium text-white"
            >
              <SpeakerIcon className="h-5 w-5" /> {t.listen}
            </button>
            <a
              href={`/s/${d.worker.shareToken}`}
              target="_blank"
              rel="noreferrer"
              className="flex-1 rounded-xl border border-slate-300 py-2.5 text-center font-medium"
            >
              {t.shareLink}
            </a>
          </div>
        </Card>
        <Card>
          <EntryList
            rows={d.entries}
            onFix={(entryId, _type, amountPaise) =>
              amountPaise && fix.mutate({ id: entryId, amountPaise })
            }
            onVoid={(entryId) => remove.mutate(entryId)}
          />
        </Card>
      </main>
    </div>
  );
}
