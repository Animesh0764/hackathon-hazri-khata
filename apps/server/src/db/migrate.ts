import type { Sqlite } from "./client";

/**
 * Schema as plain SQL, applied idempotently at boot. Kept next to schema.ts;
 * the repository tests fail if the two drift apart.
 */
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS business (
    id TEXT PRIMARY KEY,
    owner_name TEXT NOT NULL,
    shop_name TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'hi',
    weekly_off INTEGER,
    deduction_cap_pct INTEGER,
    month_divisor TEXT NOT NULL DEFAULT '30',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS worker (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    nicknames TEXT NOT NULL DEFAULT '[]',
    language TEXT NOT NULL DEFAULT 'hi',
    phone TEXT,
    share_token TEXT NOT NULL UNIQUE,
    weekly_off INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    joined_on TEXT NOT NULL,
    left_on TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate (
    id TEXT PRIMARY KEY,
    worker_id TEXT NOT NULL REFERENCES worker(id),
    pay_type TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    effective_from TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS entry (
    id TEXT PRIMARY KEY,
    worker_id TEXT NOT NULL REFERENCES worker(id),
    type TEXT NOT NULL,
    date TEXT NOT NULL,
    amount_paise INTEGER,
    label TEXT,
    supersedes_id TEXT,
    source TEXT NOT NULL,
    transcript TEXT,
    utterance_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS entry_worker_date ON entry(worker_id, date)`,
  `CREATE INDEX IF NOT EXISTS entry_utterance ON entry(utterance_id)`,
  `CREATE TABLE IF NOT EXISTS utterance (
    id TEXT PRIMARY KEY,
    transcript TEXT NOT NULL,
    alternates TEXT NOT NULL DEFAULT '[]',
    interpreter TEXT NOT NULL,
    score REAL NOT NULL,
    outcome TEXT,
    created_at TEXT NOT NULL
  )`,
];

export function migrate(db: Sqlite): void {
  db.transaction(() => {
    for (const sql of STATEMENTS) db.exec(sql);
  })();
}

/** Drops every row (used by the demo reset). */
export function wipe(db: Sqlite): void {
  db.transaction(() => {
    for (const t of ["entry", "rate", "utterance", "worker", "business"])
      db.exec(`DELETE FROM ${t}`);
  })();
}
