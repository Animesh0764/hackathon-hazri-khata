import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** One business per database: this prototype runs one shop per install. */
export const business = sqliteTable("business", {
  id: text("id").primaryKey(),
  ownerName: text("owner_name").notNull(),
  shopName: text("shop_name").notNull().default(""),
  language: text("language", { enum: ["hi", "en"] })
    .notNull()
    .default("hi"),
  weeklyOff: integer("weekly_off"),
  deductionCapPct: integer("deduction_cap_pct"),
  monthDivisor: text("month_divisor", { enum: ["30", "days_in_month"] })
    .notNull()
    .default("30"),
  createdAt: text("created_at").notNull(),
});

export const worker = sqliteTable("worker", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  nicknames: text("nicknames", { mode: "json" }).$type<string[]>().notNull().default([]),
  language: text("language", { enum: ["hi", "en"] })
    .notNull()
    .default("hi"),
  phone: text("phone"),
  shareToken: text("share_token").notNull().unique(),
  weeklyOff: integer("weekly_off"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  joinedOn: text("joined_on").notNull(),
  leftOn: text("left_on"),
  createdAt: text("created_at").notNull(),
});

/** Pay rate history: never edited, a change is a new row with a later effective date. */
export const rate = sqliteTable("rate", {
  id: text("id").primaryKey(),
  workerId: text("worker_id")
    .notNull()
    .references(() => worker.id),
  payType: text("pay_type", { enum: ["daily", "monthly"] }).notNull(),
  amountPaise: integer("amount_paise").notNull(),
  effectiveFrom: text("effective_from").notNull(),
  createdAt: text("created_at").notNull(),
});

/** Append-only ledger. Corrections insert a new row pointing at the one they replace. */
export const entry = sqliteTable("entry", {
  id: text("id").primaryKey(),
  workerId: text("worker_id")
    .notNull()
    .references(() => worker.id),
  type: text("type").notNull(),
  date: text("date").notNull(),
  amountPaise: integer("amount_paise"),
  label: text("label"),
  supersedesId: text("supersedes_id"),
  source: text("source").notNull(),
  transcript: text("transcript"),
  utteranceId: text("utterance_id"),
  createdAt: text("created_at").notNull(),
});

/** Every sentence the owner said, for accuracy tracking (pilot metric: correction rate). */
export const utterance = sqliteTable("utterance", {
  id: text("id").primaryKey(),
  transcript: text("transcript").notNull(),
  alternates: text("alternates", { mode: "json" }).$type<string[]>().notNull().default([]),
  interpreter: text("interpreter").notNull(),
  score: real("score").notNull(),
  outcome: text("outcome"),
  createdAt: text("created_at").notNull(),
});
