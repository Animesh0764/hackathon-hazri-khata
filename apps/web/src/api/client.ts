import { localToday } from "../lib/today";
import type {
  Business,
  Capabilities,
  InterpretResponse,
  PublicStatement,
  SaveEntry,
  SetupPayload,
  StatementResult,
  Summary,
  Worker,
} from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers:
        init?.body && !(init.body instanceof Blob)
          ? { "content-type": "application/json", ...init.headers }
          : init?.headers,
    });
  } catch {
    throw new ApiError(0, "offline", "Server se baat nahi ho pa rahi");
  }
  const isJson = res.headers.get("content-type")?.includes("json");
  const body = isJson ? await res.json() : undefined;
  if (!res.ok)
    throw new ApiError(res.status, body?.error ?? "error", body?.message ?? res.statusText);
  return body as T;
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const today = () => localToday();

export const api = {
  business: () => call<{ business: Business | null; setupComplete: boolean }>("/api/business"),
  capabilities: () => call<Capabilities>("/api/capabilities"),
  summary: () => call<Summary>(`/api/summary?today=${today()}`),
  setup: (p: Omit<SetupPayload, "today">) =>
    call<{ business: Business; workers: Worker[] }>(
      "/api/business/setup",
      post({ ...p, today: today() }),
    ),
  updateRules: (p: Partial<Pick<Business, "weeklyOff" | "deductionCapPct" | "language">>) =>
    call<Business>("/api/business/rules", { method: "PATCH", body: JSON.stringify(p) }),
  workers: () => call<{ workers: Worker[] }>("/api/workers"),
  createWorker: (w: {
    name: string;
    payType: "daily" | "monthly";
    ratePaise: number;
    nicknames?: string[];
  }) => call<{ worker: Worker }>("/api/workers", post({ ...w, today: today() })),
  updateWorker: (
    id: string,
    patch: Partial<Pick<Worker, "name" | "nicknames" | "weeklyOff" | "active">>,
  ) =>
    call<{ worker: Worker }>(`/api/workers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  addRate: (
    id: string,
    r: { payType: "daily" | "monthly"; amountPaise: number; effectiveFrom: string },
  ) => call<{ worker: Worker }>(`/api/workers/${id}/rates`, post(r)),
  ledger: (id: string, month?: string) =>
    call<StatementResult & { worker: Worker }>(
      `/api/workers/${id}/ledger?today=${today()}${month ? `&month=${month}` : ""}`,
    ),
  publicStatement: (token: string, month?: string) =>
    call<PublicStatement>(`/api/s/${token}?today=${today()}${month ? `&month=${month}` : ""}`),
  interpret: (transcript: string, alternates: string[] = []) =>
    call<InterpretResponse>("/api/interpret", post({ transcript, alternates, today: today() })),
  saveEntries: (p: {
    utteranceId?: string | null;
    transcript?: string;
    source: "voice" | "text" | "tap" | "llm";
    edited?: boolean;
    entries: SaveEntry[];
  }) =>
    call<{ entries: unknown[] }>(
      "/api/entries/batch",
      post({ ...p, utteranceId: p.utteranceId ?? undefined, today: today() }),
    ),
  discardUtterance: (id: string) =>
    call<{ ok: boolean }>(`/api/utterances/${id}/discard`, post({})),
  correctEntry: (id: string, patch: { type?: string; amountPaise?: number }) =>
    call(`/api/entries/${id}/correct`, post({ ...patch, today: today() })),
  voidEntry: (id: string) => call(`/api/entries/${id}/void`, post({})),
  reset: (mode: "demo" | "empty") => call("/api/dev/reset", post({ mode, today: today() })),
  stt: (audio: Blob, lang: string) =>
    call<{ transcript: string }>(`/api/stt?lang=${lang}`, {
      method: "POST",
      body: audio,
      headers: { "content-type": audio.type || "audio/webm" },
    }),
  tts: async (text: string, lang: "hi-IN" | "en-IN"): Promise<Blob> => {
    const res = await fetch("/api/tts", {
      ...post({ text, lang }),
      headers: { "content-type": "application/json" },
    });
    if (!res.ok) throw new ApiError(res.status, "tts_failed", "tts failed");
    return res.blob();
  },
};
