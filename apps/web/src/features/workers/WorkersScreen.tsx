import { formatINR, parseWorkerList } from "@hk/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import { useT } from "../../i18n";
import { Spinner } from "../../ui/bits";
import { MicBar } from "../../ui/MicBar";
import { useLang } from "../../useLang";
import { useVoice } from "../../voice/VoiceProvider";

export function WorkersScreen() {
  const t = useT();
  const { lang } = useLang();
  const { say } = useVoice();
  const qc = useQueryClient();
  const workers = useQuery({ queryKey: ["workers"], queryFn: api.workers });
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [payType, setPayType] = useState<"daily" | "monthly">("daily");
  const [msg, setMsg] = useState<string>();

  const add = useMutation({
    mutationFn: (w: { name: string; payType: "daily" | "monthly"; ratePaise: number }) =>
      api.createWorker(w),
    onSuccess: async ({ worker }) => {
      setName("");
      setRate("");
      const line = lang === "hi" ? `${worker.name} जोड़ दिया।` : `Added ${worker.name}.`;
      setMsg(line);
      void say(line, lang);
      await qc.invalidateQueries();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(rate);
    if (!name.trim() || !(n > 0)) return;
    add.mutate({ name: name.trim(), payType, ratePaise: Math.round(n * 100) });
  };

  /** "Naya worker Sonu, 500 roz" by voice */
  const onHeard = (alts: string[]) => {
    const drafts = parseWorkerList(alts[0] ?? "").filter((d) => d.ratePaise && d.payType);
    if (!drafts.length) {
      const line =
        lang === "hi"
          ? "नाम और पैसा बोलिए, जैसे: सोनू 500 रोज़"
          : "Say a name and pay, e.g. Sonu 500 a day";
      setMsg(line);
      void say(line, lang);
      return;
    }
    for (const d of drafts)
      add.mutate({
        name: d.name,
        payType: d.payType as "daily" | "monthly",
        ratePaise: d.ratePaise as number,
      });
  };

  const share = async (token: string) => {
    const url = `${location.origin}/s/${token}`;
    try {
      if (navigator.share) await navigator.share({ url, title: t.listenPay });
      else {
        await navigator.clipboard.writeText(url);
        setMsg(t.copied);
      }
    } catch {
      setMsg(url);
    }
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center gap-3 px-4 pt-4">
        <Link to="/" className="rounded-full bg-white px-3 py-2 text-sm shadow-sm">
          ← {t.home}
        </Link>
        <h1 className="font-bold text-2xl text-brand-ink">{t.workers}</h1>
      </header>
      <main className="flex-1 space-y-3 p-4">
        {msg && (
          <p role="status" className="rounded-xl bg-brand/10 p-2 text-brand-ink text-sm">
            {msg}
          </p>
        )}
        {workers.isLoading ? (
          <Spinner />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {workers.data?.workers.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <Link to={`/workers/${w.id}`} className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-lg">{w.name}</p>
                  <p className="text-slate-500 text-sm">
                    {w.currentRate
                      ? `${formatINR(w.currentRate.amountPaise)} ${w.currentRate.payType === "daily" ? t.perDay : t.perMonth}`
                      : ""}
                  </p>
                </Link>
                <button
                  type="button"
                  onClick={() => void share(w.shareToken)}
                  className="rounded-full border border-slate-300 px-3 py-1.5 text-sm"
                >
                  {t.shareLink}
                </button>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={submit}
          className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4"
        >
          <h2 className="font-semibold">{t.addWorker}</h2>
          <input
            aria-label={t.name}
            placeholder={t.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <div className="flex gap-2">
            <input
              aria-label={t.rate}
              placeholder="₹"
              inputMode="numeric"
              value={rate}
              onChange={(e) => setRate(e.target.value.replace(/[^\d]/g, ""))}
              className="w-32 rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              aria-label="pay type"
              value={payType}
              onChange={(e) => setPayType(e.target.value as "daily" | "monthly")}
              className="rounded-lg border border-slate-300 bg-white px-2"
            >
              <option value="daily">{t.daily}</option>
              <option value="monthly">{t.monthly}</option>
            </select>
            <button
              type="submit"
              disabled={add.isPending}
              className="flex-1 rounded-lg bg-brand font-medium text-white disabled:opacity-40"
            >
              +
            </button>
          </div>
        </form>
      </main>
      <div className="sticky bottom-0">
        <MicBar
          lang={lang}
          busy={add.isPending}
          onSubmit={onHeard}
          hint={lang === "hi" ? "बोलिए: नया वर्कर सोनू, 500 रोज़" : "Say: new worker Sonu, 500 a day"}
        />
      </div>
    </div>
  );
}
