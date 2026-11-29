import { type FormEvent, useRef, useState } from "react";
import { type Lang, useT } from "../i18n";
import { useListen } from "../voice/VoiceProvider";

interface Props {
  lang: Lang;
  /** alternates[0] is the best guess */
  onSubmit(alternates: string[], source: "voice" | "text"): void | Promise<void>;
  busy?: boolean;
  hint?: string;
  onMicFail?(code: string): void;
}

/**
 * Push-to-talk bar. Hold the button and speak, or tap once to start and tap again to stop.
 * The text box always works and becomes primary when the mic can't.
 */
export function MicBar({ lang, onSubmit, busy = false, hint, onMicFail }: Props) {
  const t = useT();
  const [text, setText] = useState("");
  const pressedAt = useRef(0);
  const listen = useListen(lang, (alts) => onSubmit(alts, "voice"), onMicFail);
  const listening = listen.state === "listening";
  const working = busy || listen.state === "processing";

  const down = () => {
    if (working) return;
    if (listening) {
      listen.stop();
      return;
    }
    pressedAt.current = Date.now();
    listen.start();
  };
  const up = () => {
    // a long press is "hold to talk": release ends it; a short tap keeps listening
    if (listening && pressedAt.current && Date.now() - pressedAt.current > 450) listen.stop();
    pressedAt.current = 0;
  };

  const submitText = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || working) return;
    setText("");
    onSubmit([v], "text");
  };

  const banner =
    listen.lastError === "not-allowed" || listen.lastError === "audio-capture"
      ? t.micBlocked
      : listen.lastError === "unsupported"
        ? t.micUnsupported
        : undefined;

  return (
    <div className="border-slate-200 border-t bg-white/95 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur">
      <div aria-live="polite" className="mb-2 min-h-6 text-center text-slate-700">
        {listening ? (
          <span className="font-medium text-brand">{listen.interim || t.listening}</span>
        ) : working ? (
          <span className="text-slate-500">
            {listen.interim ? `“${listen.interim}” — ` : ""}
            {t.thinking}
          </span>
        ) : banner ? (
          <span className="text-amber-700">{banner}</span>
        ) : (
          <span className="text-slate-500 text-sm">{hint ?? t.example}</span>
        )}
      </div>
      <div className={`flex items-center gap-3 ${listen.preferText ? "flex-row-reverse" : ""}`}>
        <button
          type="button"
          aria-label={t.holdToTalk}
          aria-pressed={listening}
          disabled={working}
          onPointerDown={down}
          onPointerUp={up}
          onPointerLeave={up}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative flex shrink-0 select-none items-center justify-center rounded-full text-white shadow-lg transition ${
            listen.preferText ? "h-12 w-12" : "h-20 w-20"
          } ${listening ? "scale-110 bg-red-600" : working ? "bg-slate-400" : "bg-brand active:scale-95"}`}
        >
          {listening && (
            <span className="absolute inset-0 animate-ping rounded-full bg-red-500/40" />
          )}
          <MicIcon className={listen.preferText ? "h-6 w-6" : "h-9 w-9"} />
        </button>
        <form onSubmit={submitText} className="flex flex-1 gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.typeHere}
            aria-label={t.typeHere}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-3 text-base outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={!text.trim() || working}
            className="rounded-xl bg-slate-800 px-4 font-medium text-white disabled:opacity-40"
          >
            {t.send}
          </button>
        </form>
      </div>
    </div>
  );
}

export function MicIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <path d="M12 17v5" />
    </svg>
  );
}
