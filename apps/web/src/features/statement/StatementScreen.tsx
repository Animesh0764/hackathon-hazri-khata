import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api } from "../../api/client";
import { STRINGS } from "../../i18n";
import { Card, SpeakerIcon, Spinner } from "../../ui/bits";
import { useVoice } from "../../voice/VoiceProvider";
import { EntryList, StatementLines } from "../ledger/StatementView";

/** The worker's own page: one big button that explains their pay out loud. No login, read-only. */
export function StatementScreen() {
  const { token = "" } = useParams();
  const q = useQuery({
    queryKey: ["public", token],
    queryFn: () => api.publicStatement(token),
    retry: false,
  });
  const { say, speaker } = useVoice();
  const [playing, setPlaying] = useState(false);

  if (q.isLoading) return <Spinner />;
  if (q.isError || !q.data)
    return (
      <p className="p-8 text-center text-lg text-rose-700">
        {STRINGS.hi.notFound} · {STRINGS.en.notFound}
      </p>
    );
  const d = q.data;
  const t = STRINGS[d.worker.language];

  const play = async () => {
    if (playing) {
      speaker.cancel();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    await say(d.explanation.speech, d.worker.language);
    setPlaying(false);
  };

  return (
    <main className="mx-auto min-h-full max-w-md space-y-4 p-4">
      <header className="pt-2 text-center">
        <p className="text-slate-500">{d.shop}</p>
        <h1 className="font-bold text-3xl text-brand-ink">{d.explanation.title}</h1>
      </header>
      <button
        type="button"
        onClick={() => void play()}
        className={`flex w-full items-center justify-center gap-3 rounded-3xl py-8 font-bold text-2xl text-white shadow-lg ${playing ? "bg-red-600" : "bg-brand"}`}
      >
        <SpeakerIcon className="h-10 w-10" />
        {playing ? "■" : `▶ ${t.listenPay}`}
      </button>
      <Card>
        <StatementLines explanation={d.explanation} />
      </Card>
      <Card>
        <EntryList rows={d.entries} />
      </Card>
    </main>
  );
}
