import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api/client";
import { useT } from "../i18n";
import { Card } from "../ui/bits";
import { useLang } from "../useLang";
import { useVoice } from "../voice/VoiceProvider";

export function SettingsScreen() {
  const t = useT();
  const { lang, setLang } = useLang();
  const { muted, setMuted, caps, engine, speaker } = useVoice();
  const qc = useQueryClient();
  const stats = useQuery({
    queryKey: ["stats"],
    queryFn: () =>
      fetch("/api/stats").then(
        (r) =>
          r.json() as Promise<{ total: number; saved: number; edited: number; discarded: number }>,
      ),
  });
  const reset = useMutation({ mutationFn: api.reset, onSuccess: () => qc.invalidateQueries() });
  const changeLang = useMutation({
    mutationFn: (l: "hi" | "en") => api.updateRules({ language: l }),
    onSuccess: () => qc.invalidateQueries(),
  });

  const status = (on: boolean, label: string) => (
    <li className="flex justify-between">
      <span>{label}</span>
      <span className={on ? "text-emerald-700" : "text-slate-500"}>{on ? "✓" : t.keyNotSet}</span>
    </li>
  );

  return (
    <div className="min-h-full">
      <header className="flex items-center gap-3 px-4 pt-4">
        <Link to="/" className="rounded-full bg-white px-3 py-2 text-sm shadow-sm">
          ← {t.home}
        </Link>
        <h1 className="font-bold text-2xl text-brand-ink">{t.settings}</h1>
      </header>
      <main className="space-y-3 p-4">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span>{t.language}</span>
            <div className="flex gap-1">
              {(["hi", "en"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => {
                    setLang(l);
                    changeLang.mutate(l);
                  }}
                  className={`rounded-full px-3 py-1.5 ${lang === l ? "bg-brand text-white" : "bg-slate-100"}`}
                >
                  {l === "hi" ? "हिंदी" : "English"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span>{muted ? t.unmute : t.mute}</span>
            <input
              type="checkbox"
              checked={!muted}
              onChange={(e) => setMuted(!e.target.checked)}
              className="h-5 w-5 accent-teal-700"
            />
          </div>
        </Card>

        <Card>
          <h2 className="mb-2 font-semibold">Voice</h2>
          <ul className="space-y-1 text-sm">
            <li className="flex justify-between">
              <span>Speech to text</span>
              <span>
                {engine.kind === "webspeech"
                  ? "Browser (free)"
                  : engine.kind === "server"
                    ? `Server · ${caps?.stt.provider}`
                    : "—"}
              </span>
            </li>
            <li className="flex justify-between">
              <span>Text to speech</span>
              <span>
                {speaker.kind === "browser"
                  ? "Browser (free)"
                  : speaker.kind === "server"
                    ? `Server · ${caps?.tts.provider}`
                    : "—"}
              </span>
            </li>
            {status(Boolean(caps?.stt.server), "Sarvam (SARVAM_API_KEY)")}
            {status(
              Boolean(caps?.llm),
              `AI fallback (ANTHROPIC_API_KEY)${caps?.llmModel ? ` · ${caps.llmModel}` : ""}`,
            )}
          </ul>
        </Card>

        {stats.data && stats.data.total > 0 && (
          <Card>
            <h2 className="mb-2 font-semibold">Pilot metrics</h2>
            <p className="text-sm">
              {stats.data.total} sentences · {stats.data.saved} saved as heard · {stats.data.edited}{" "}
              corrected · {stats.data.discarded} cancelled
            </p>
          </Card>
        )}

        {caps?.demoMode && (
          <Card className="space-y-2">
            <button
              type="button"
              disabled={reset.isPending}
              onClick={() => reset.mutate("demo")}
              className="w-full rounded-xl border border-slate-300 py-2.5"
            >
              {t.resetDemo}
            </button>
            <button
              type="button"
              disabled={reset.isPending}
              onClick={() => reset.mutate("empty")}
              className="w-full rounded-xl border border-slate-300 py-2.5"
            >
              {t.resetEmpty}
            </button>
          </Card>
        )}
      </main>
    </div>
  );
}
