import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDeps } from "../app";
import { HttpError, ISODateSchema, MonthSchema, parse, resolveToday, sendError } from "../lib/http";
import type { WorkerView } from "../repos/store";
import { statementFor } from "../services/statement";

const CreateWorker = z.object({
  today: ISODateSchema.optional(),
  name: z.string().trim().min(1).max(80),
  nicknames: z.array(z.string().trim().min(1)).default([]),
  payType: z.enum(["daily", "monthly"]),
  ratePaise: z.number().int().positive(),
  weeklyOff: z.number().int().min(0).max(6).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
});

const PatchWorker = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  nicknames: z.array(z.string().trim().min(1)).optional(),
  weeklyOff: z.number().int().min(0).max(6).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  active: z.boolean().optional(),
  leftOn: ISODateSchema.nullable().optional(),
});

const NewRate = z.object({
  payType: z.enum(["daily", "monthly"]),
  amountPaise: z.number().int().positive(),
  effectiveFrom: ISODateSchema,
});

/** What the owner's app sees; the share token is included so the owner can share the link. */
const view = (w: WorkerView) => w;

export async function workerRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get("/api/workers", async (req) => {
    const q = req.query as { all?: string };
    return { workers: deps.store.listWorkers({ includeInactive: q.all === "1" }).map(view) };
  });

  app.post("/api/workers", async (req, reply) => {
    try {
      const body = parse(CreateWorker, req.body);
      if (!deps.store.getBusiness()) throw new HttpError(409, "not_setup");
      const today = resolveToday(body.today);
      const w = deps.store.createWorker({ ...body, joinedOn: `${today.slice(0, 7)}-01` });
      return reply.code(201).send({ worker: view(w) });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.patch("/api/workers/:id", async (req, reply) => {
    try {
      const body = parse(PatchWorker, req.body);
      const patch = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
      const w = deps.store.updateWorker((req.params as { id: string }).id, patch);
      if (!w) throw new HttpError(404, "not_found");
      return { worker: view(w) };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post("/api/workers/:id/rates", async (req, reply) => {
    try {
      const body = parse(NewRate, req.body);
      const w = deps.store.addRate((req.params as { id: string }).id, body);
      if (!w) throw new HttpError(404, "not_found");
      return reply.code(201).send({ worker: view(w) });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get("/api/workers/:id/ledger", async (req, reply) => {
    try {
      const q = parse(
        z.object({
          month: MonthSchema.optional(),
          today: ISODateSchema.optional(),
          lang: z.enum(["hi", "en"]).optional(),
        }),
        req.query,
      );
      const w = deps.store.getWorker((req.params as { id: string }).id);
      if (!w) throw new HttpError(404, "not_found");
      const today = resolveToday(q.today);
      const lang = q.lang ?? deps.store.getBusiness()?.language ?? "hi";
      return { worker: view(w), ...statementFor(deps.store, w, q.month, today, lang) };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  /** Public, read-only statement for the worker (opened from a shared link). */
  app.get("/api/s/:token", async (req, reply) => {
    try {
      const q = parse(
        z.object({
          month: MonthSchema.optional(),
          today: ISODateSchema.optional(),
          lang: z.enum(["hi", "en"]).optional(),
        }),
        req.query,
      );
      const w = deps.store.getWorkerByToken((req.params as { token: string }).token);
      if (!w) throw new HttpError(404, "not_found");
      const today = resolveToday(q.today);
      const { statement, explanation, entries } = statementFor(
        deps.store,
        w,
        q.month,
        today,
        q.lang ?? (w.language as "hi" | "en"),
      );
      return {
        worker: { name: w.name, language: w.language },
        shop: deps.store.getBusiness()?.shopName ?? "",
        statement,
        explanation,
        entries,
      };
    } catch (err) {
      return sendError(reply, err);
    }
  });
}
