import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

let ready: Promise<void> | null = null;

/**
 * Startup / first-use schema check. schema.sql is idempotent (CREATE ... IF NOT EXISTS everywhere), so running it
 * guarantees newer tables such as group_orders exist even if `npm run migrate` was not re-run after a deploy.
 * Memoized: the SQL runs once per process, and a failure is retried on the next call.
 */
export function ensureSchema(): Promise<void> {
  ready ??= (async () => {
    const sql = await readFile(fileURLToPath(new URL("./schema.sql", import.meta.url)), "utf8");
    await pool.query(sql);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}
