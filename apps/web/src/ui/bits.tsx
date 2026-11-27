import { formatINR } from "@hk/domain";
import { type ReactNode, useEffect } from "react";

export function Money({ paise, className = "" }: { paise: number; className?: string }) {
  return <span className={`tabular-nums ${className}`}>{formatINR(paise)}</span>;
}

const MARK_STYLES: Record<string, string> = {
  present: "bg-emerald-100 text-emerald-800",
  absent: "bg-rose-100 text-rose-800",
  half_day: "bg-amber-100 text-amber-800",
  extra_day: "bg-sky-100 text-sky-800",
  advance: "bg-violet-100 text-violet-800",
  wage_paid: "bg-teal-100 text-teal-800",
  opening_balance: "bg-violet-100 text-violet-800",
};

export function Chip({ kind, children }: { kind: string | null; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-medium text-sm ${kind ? (MARK_STYLES[kind] ?? "bg-slate-100 text-slate-700") : "bg-slate-100 text-slate-500"}`}
    >
      {children}
    </span>
  );
}

export function Toast({ message, onDone }: { message: string | undefined; onDone(): void }) {
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(onDone, 2600);
    return () => clearTimeout(id);
  }, [message, onDone]);
  if (!message) return null;
  return (
    <div
      role="status"
      className="-translate-x-1/2 fixed top-4 left-1/2 z-50 rounded-full bg-slate-900 px-5 py-2.5 text-white shadow-lg"
    >
      {message}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function Spinner() {
  return (
    <div className="mx-auto my-10 h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-brand" />
  );
}

export function SpeakerIcon({ className = "" }: { className?: string }) {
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
      <path d="M11 5 6 9H2v6h4l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M19 5a10 10 0 0 1 0 14" />
    </svg>
  );
}
