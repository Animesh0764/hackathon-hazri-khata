import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

export type Sqlite = Database.Database;

/** Opens (and creates if needed) the SQLite file. Pass ":memory:" in tests. */
export function openDatabase(path: string): Sqlite {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}
