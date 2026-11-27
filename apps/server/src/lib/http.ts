import type { FastifyReply } from "fastify";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Validate input with zod; a failure becomes a 400 with readable issues. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError(
      400,
      "invalid_request",
      r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  }
  return r.data;
}

export function sendError(reply: FastifyReply, err: unknown) {
  if (err instanceof HttpError) {
    return reply.code(err.status).send({ error: err.code, message: err.message });
  }
  reply.log.error(err);
  return reply.code(500).send({ error: "internal_error", message: "Something went wrong" });
}

export const ISODateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
export const MonthSchema = z.string().regex(/^\d{4}-\d{2}$/, "expected YYYY-MM");

/** The calendar date in India right now. Containers run in UTC, shops run in IST. */
export function indiaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Client-supplied "today" (the owner's phone date) if valid and within a day of India time. */
export function resolveToday(clientToday: string | undefined, now: Date = new Date()): string {
  const server = indiaToday(now);
  if (!clientToday || !/^\d{4}-\d{2}-\d{2}$/.test(clientToday)) return server;
  const diff = Math.abs(Date.parse(`${clientToday}T00:00:00Z`) - Date.parse(`${server}T00:00:00Z`));
  return diff <= 86_400_000 ? clientToday : server;
}
