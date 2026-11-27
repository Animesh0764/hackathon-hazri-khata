import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { api } from "./api/client";
import { HomeScreen } from "./features/home/HomeScreen";
import { LedgerScreen } from "./features/ledger/LedgerScreen";
import { SettingsScreen } from "./features/SettingsScreen";
import { SetupScreen } from "./features/setup/SetupScreen";
import { StatementScreen } from "./features/statement/StatementScreen";
import { WorkersScreen } from "./features/workers/WorkersScreen";
import { type Lang, LangContext, STRINGS } from "./i18n";
import { Spinner } from "./ui/bits";
import type { SttEngine } from "./voice/stt";
import type { Speaker } from "./voice/tts";
import { VoiceProvider } from "./voice/VoiceProvider";

function readLang(): Lang {
  try {
    return localStorage.getItem("hk.lang") === "en" ? "en" : "hi";
  } catch {
    return "hi";
  }
}

/** Owner screens need a set-up business; the worker's statement page never does. */
function OwnerGate({ children }: { children: ReactNode }) {
  const business = useQuery({ queryKey: ["business"], queryFn: api.business });
  if (business.isLoading) return <Spinner />;
  if (business.isError)
    return (
      <p className="p-6 text-center text-rose-700">
        {STRINGS.hi.offline} · {STRINGS.en.offline}
      </p>
    );
  if (!business.data?.setupComplete) return <SetupScreen />;
  return <>{children}</>;
}

function Shell({
  engine,
  speaker,
}: {
  engine?: SttEngine | undefined;
  speaker?: Speaker | undefined;
}) {
  const caps = useQuery({
    queryKey: ["caps"],
    queryFn: api.capabilities,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [lang, setLangState] = useState<Lang>(readLang);
  const langValue = useMemo(
    () => ({
      lang,
      setLang: (l: Lang) => {
        setLangState(l);
        try {
          localStorage.setItem("hk.lang", l);
        } catch {
          /* storage unavailable */
        }
      },
    }),
    [lang],
  );
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <LangContext.Provider value={langValue}>
      <VoiceProvider
        caps={caps.data}
        {...(engine ? { engine } : {})}
        {...(speaker ? { speaker } : {})}
      >
        <div className="mx-auto h-full max-w-md">
          <Routes>
            <Route path="/s/:token" element={<StatementScreen />} />
            <Route
              path="*"
              element={
                <OwnerGate>
                  <Routes>
                    <Route path="/" element={<HomeScreen />} />
                    <Route path="/workers" element={<WorkersScreen />} />
                    <Route path="/workers/:id" element={<LedgerScreen />} />
                    <Route path="/settings" element={<SettingsScreen />} />
                    <Route path="*" element={<HomeScreen />} />
                  </Routes>
                </OwnerGate>
              }
            />
          </Routes>
        </div>
      </VoiceProvider>
    </LangContext.Provider>
  );
}

export function App({
  engine,
  speaker,
  client,
}: {
  engine?: SttEngine;
  speaker?: Speaker;
  client?: QueryClient;
} = {}) {
  const [qc] = useState(
    () =>
      client ??
      new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }),
  );
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Shell engine={engine} speaker={speaker} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
