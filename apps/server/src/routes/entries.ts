import { ATTENDANCE_TYPES, effectiveEntries, isAttendance, MONEY_TYPES, monthOf } from "@hk/domain";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDeps } from "../app";
import { ISODateSchema, parse, resolveToday, sendError } from "../lib/http";
import { interpretUtterance } from "../services/interpret";
import { correctEntry, saveEntries, voidEntry, warningsFor } from "../services/ledger";
import { statementFor } from "../services/statement";

const EntryType = z.enum([...ATTENDANCE_TYPES, ...MONEY_TYPES]);

const InterpretBody = z.object({
  transcript: z.string().max(1000),
  alternates: z.array(z.string().max(1000)).max(5).default([]),
  today: ISODateSchema.optional(),
});

const BatchBody = z.object({
  utteranceId: z.string().max(64).optional(),
  transcript: z.string().max(1000).optional(),
  source: z.enum(["voice", "text", "tap", "llm"]).default("voice"),
  edited: z.boolean().optional(),
  today: ISODateSchema.optional(),
  entries: z
    .array(
      z.object({
        workerId: z.string(),
        type: EntryType,
        date: ISODateSchema,
        amountPaise: z.number().int().positive().nullable().optional(),
        label: z.string().max(40).nullable().optional(),
      }),
    )
    .min(1)
    .max(100),
});

export async function entryRoutes(app: FastifyInstance, deps: AppDeps) {
  /**
   * Turns what the owner said into draft entries (nothing is saved here).
   * For a pay question it also returns the statements, so the app can answer aloud.
   */
  app.post("/api/interpret", async (req, reply) => {
    try {
      const body = parse(InterpretBody, req.body);
      const today = resolveToday(body.today);
      const workers = deps.store.listWorkers();
      const interpretation = await interpretUtterance(body, workers, today, deps.llm);
      const utteranceId = body.transcript.trim()
        ? deps.store.logUtterance({
            transcript: body.transcript,
            alternates: body.alternates,
            interpreter: interpretation.interpreter,
            score: interpretation.score,
          })
        : null;
      const warnings = warningsFor(deps.store, interpretation.entries, new Date());
      const lang = deps.store.getBusiness()?.language ?? "hi";
      const answers =
        interpretation.intent === "query"
          ? (interpretation.queryWorkerIds.length
              ? workers.filter((w) => interpretation.queryWorkerIds.includes(w.id))
              : workers
            ).map((w) => ({
              workerId: w.id,
              ...statementFor(deps.store, w, monthOf(today), today, lang),
            }))
          : [];
      return { utteranceId, interpretation, warnings, answers, today };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post("/api/entries/batch", async (req, reply) => {
    try {
      const body = parse(BatchBody, req.body);
      const today = resolveToday(body.today);
      const saved = saveEntries(deps.store, body, today);
      return reply.code(201).send({ entries: saved });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post("/api/utterances/:id/discard", async (req) => {
    deps.store.setUtteranceOutcome((req.params as { id: string }).id, "discarded");
    return { ok: true };
  });

  app.get("/api/stats", async () => deps.store.utteranceStats());

  app.post("/api/entries/:id/correct", async (req, reply) => {
    try {
      const body = parse(
        z.object({
          type: EntryType.optional(),
          amountPaise: z.number().int().positive().optional(),
          date: ISODateSchema.optional(),
          today: ISODateSchema.optional(),
        }),
        req.body,
      );
      const entry = correctEntry(
        deps.store,
        (req.params as { id: string }).id,
        body,
        resolveToday(body.today),
      );
      return reply.code(201).send({ entry });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post("/api/entries/:id/void", async (req, reply) => {
    try {
      const entry = voidEntry(deps.store, (req.params as { id: string }).id);
      return reply.code(201).send({ entry });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  /** Home screen: each worker's mark for today and what they are owed so far this month. */
  app.get("/api/summary", async (req, reply) => {
    try {
      const q = parse(z.object({ today: ISODateSchema.optional() }), req.query);
      const today = resolveToday(q.today);
      const lang = deps.store.getBusiness()?.language ?? "hi";
      const effective = effectiveEntries(deps.store.entriesFor());
      const workers = deps.store.listWorkers().map((w) => {
        const mark = effective.find(
          (e) => e.workerId === w.id && e.date === today && isAttendance(e.type),
        );
        const { statement } = statementFor(deps.store, w, monthOf(today), today, lang);
        return {
          id: w.id,
          name: w.name,
          nicknames: w.nicknames,
          weeklyOff: w.weeklyOff,
          shareToken: w.shareToken,
          currentRate: w.currentRate,
          todayMark: mark?.type ?? null,
          netPaise: statement.netPaise,
          grossPaise: statement.grossPaise,
        };
      });
      return { today, business: deps.store.getBusiness() ?? null, workers };
    } catch (err) {
      return sendError(reply, err);
    }
  });
}
