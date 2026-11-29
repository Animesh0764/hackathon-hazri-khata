import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "../api/client";
import type { Capabilities } from "../api/types";
import type { Lang } from "../i18n";
import { pickEngine, type SttEngine, type SttErrorCode } from "./stt";
import { pickSpeaker, type Speaker } from "./tts";

export type MicState = "idle" | "listening" | "processing";

interface VoiceApi {
  engine: SttEngine;
  speaker: Speaker;
  caps: Capabilities | undefined;
  muted: boolean;
  setMuted(m: boolean): void;
  /** Speaks (unless muted). Always resolves. */
  say(text: string, lang: Lang): Promise<void>;
}

const VoiceContext = createContext<VoiceApi | undefined>(undefined);

export function VoiceProvider({
  children,
  caps,
  engine: engineOverride,
  speaker: speakerOverride,
}: {
  children: ReactNode;
  caps: Capabilities | undefined;
  engine?: SttEngine;
  speaker?: Speaker;
}) {
  const [muted, setMutedState] = useState(() => {
    try {
      return localStorage.getItem("hk.muted") === "1";
    } catch {
      return false;
    }
  });
  const engine = useMemo(
    () =>
      engineOverride ??
      pickEngine({
        serverStt: Boolean(caps?.stt.server),
        transcribe: async (a, l) => (await api.stt(a, l)).transcript,
      }),
    [engineOverride, caps?.stt.server],
  );
  const speaker = useMemo(
    () =>
      speakerOverride ?? pickSpeaker({ serverTts: Boolean(caps?.tts.server), fetchAudio: api.tts }),
    [speakerOverride, caps?.tts.server],
  );

  // Browsers load voice lists asynchronously; touch it once so the Hindi voice is ready.
  useEffect(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.getVoices();
  }, []);

  const setMuted = useCallback(
    (m: boolean) => {
      setMutedState(m);
      if (m) speaker.cancel();
      try {
        localStorage.setItem("hk.muted", m ? "1" : "0");
      } catch {
        /* storage unavailable */
      }
    },
    [speaker],
  );

  const say = useCallback(
    (text: string, lang: Lang) => (muted ? Promise.resolve() : speaker.speak(text, lang)),
    [muted, speaker],
  );

  const value = useMemo(
    () => ({ engine, speaker, caps, muted, setMuted, say }),
    [engine, speaker, caps, muted, setMuted, say],
  );
  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceApi {
  const v = useContext(VoiceContext);
  if (!v) throw new Error("useVoice outside VoiceProvider");
  return v;
}

export interface ListenResult {
  state: MicState;
  interim: string;
  /** set after repeated failures or when the mic cannot work: show the text box prominently */
  preferText: boolean;
  lastError: SttErrorCode | undefined;
  start(): void;
  stop(): void;
  setProcessing(p: boolean): void;
}

/**
 * One push-to-talk turn: start → interim text → final alternates → onHeard(alternates).
 * Two silent/failed turns in a row switch the UI to typing.
 */
export function useListen(
  lang: Lang,
  /** may return a promise; the mic shows "thinking" until it settles */
  onHeard: (alternates: string[]) => void | Promise<void>,
  onFail?: (code: SttErrorCode) => void,
): ListenResult {
  const { engine, speaker } = useVoice();
  const [state, setState] = useState<MicState>("idle");
  const [interim, setInterim] = useState("");
  const [failures, setFailures] = useState(0);
  const [lastError, setLastError] = useState<SttErrorCode>();
  const heardRef = useRef(onHeard);
  const failRef = useRef(onFail);
  heardRef.current = onHeard;
  failRef.current = onFail;

  useEffect(() => () => engine.abort(), [engine]);

  const fail = useCallback((code: SttErrorCode) => {
    setLastError(code);
    setState("idle");
    if (code !== "aborted") setFailures((f) => f + 1);
    failRef.current?.(code);
  }, []);

  const start = useCallback(() => {
    speaker.cancel();
    setInterim("");
    setLastError(undefined);
    engine.start(lang === "hi" ? "hi-IN" : "en-IN", {
      onStart: () => setState("listening"),
      onInterim: (t) => setInterim(t),
      onResult: (alts) => {
        if (!alts.length || !alts[0]?.trim()) return fail("no-speech");
        setFailures(0);
        setState("processing");
        void Promise.resolve()
          .then(() => heardRef.current(alts))
          .catch(() => {})
          .finally(() => setState((s) => (s === "processing" ? "idle" : s)));
      },
      onError: (code) => fail(code),
      onEnd: () => setState((s) => (s === "listening" ? "idle" : s)),
    });
    setState("listening");
  }, [engine, speaker, lang, fail]);

  const stop = useCallback(() => engine.stop(), [engine]);
  const setProcessing = useCallback((p: boolean) => setState(p ? "processing" : "idle"), []);

  const hard =
    engine.kind === "none" ||
    lastError === "not-allowed" ||
    lastError === "audio-capture" ||
    lastError === "unsupported";
  return {
    state,
    interim,
    preferText: hard || failures >= 2,
    lastError,
    start,
    stop,
    setProcessing,
  };
}
