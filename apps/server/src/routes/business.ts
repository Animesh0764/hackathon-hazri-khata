import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDeps } from "../app";
import { wipe } from "../db/migrate";
import { seedDemo } from "../db/seed";
import { HttpError, ISODateSchema, parse, resolveToday, sendError } from "../lib/http";
import { saveEntries } from "../services/ledger";

const SetupBody = z.object({
  today: ISODateSchema.optional(),
  ownerName: z.string().trim().min(1).max(80),
  shopName: z.string().trim().max(120).default(""),
  language: z.enum(["hi", "en"]).default("hi"),
  weeklyOff: z.number().int().min(0).max(6).nullable().default(0),
  deductionCapPct: z.number().int().min(1).max(100).nullable().default(50),
  workers: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        nicknames: z.array(z.string().trim().min(1)).default([]),
        payType: z.enum(["daily", "monthly"]),
        ratePaise: z.number().int().positive(),
        openingBalancePaise: z.number().int().nonnegative().default(0),
      }),
    )
    .min(1)
    .max(50),
});

const RulesBody = z.object({
  weeklyOff: z.number().int().min(0).max(6).nullable().optional(),
  deductionCapPct: z.number().int().min(1).max(100).nullable().optional(),
  monthDivisor: z.enum(["30", "days_in_month"]).optional(),
  language: z.enum(["hi", "en"]).optional(),
});

export async function businessRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get("/api/business", async () => {
    const business = deps.store.getBusiness() ?? null;
    return { business, setupComplete: Boolean(business) };
  });

  /** Finishes voice/typed setup in one transaction-like call. */
  app.post("/api/business/setup", async (req, reply) => {
    try {
      const body = parse(SetupBody, req.body);
      const today = resolveToday(body.today);
      if (deps.store.getBusiness()) throw new HttpError(409, "already_setup");
      deps.store.saveBusiness({
        ownerName: body.ownerName,
        shopName: body.shopName,
        language: body.language,
        weeklyOff: body.weeklyOff,
        deductionCapPct: body.deductionCapPct,
        monthDivisor: "30",
      });
      const firstOfMonth = `${today.slice(0, 7)}-01`;
      const workers = body.workers.map((w) =>
        deps.store.createWorker({ ...w, joinedOn: firstOfMonth, weeklyOff: body.weeklyOff }),
      );
      const dues = body.workers
        .map((w, i) => ({ w, created: workers[i] }))
        .filter(({ w, created }) => created && w.openingBalancePaise > 0)
        .map(({ w, created }) => ({
          workerId: (created as { id: string }).id,
          type: "opening_balance" as const,
          date: firstOfMonth,
          amountPaise: w.openingBalancePaise,
        }));
      if (dues.length) saveEntries(deps.store, { source: "voice", entries: dues }, today);
      return reply.code(201).send({ business: deps.store.getBusiness(), workers });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.patch("/api/business/rules", async (req, reply) => {
    try {
      const body = parse(RulesBody, req.body);
      const b = deps.store.getBusiness();
      if (!b) throw new HttpError(404, "not_setup");
      const { id: _id, createdAt: _c, ...rest } = b;
      return deps.store.saveBusiness({
        ...rest,
        ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
      });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  /** Demo controls: reload sample data, or start empty to try voice setup. Only in DEMO_MODE. */
  app.post("/api/dev/reset", async (req, reply) => {
    try {
      if (!deps.config.DEMO_MODE) throw new HttpError(404, "not_found");
      const body = parse(
        z.object({ mode: z.enum(["demo", "empty"]), today: ISODateSchema.optional() }),
        req.body ?? {},
      );
      wipe(deps.sqlite);
      if (body.mode === "demo") seedDemo(deps.store, resolveToday(body.today));
      return { ok: true, mode: body.mode };
    } catch (err) {
      return sendError(reply, err);
    }
  });
}
