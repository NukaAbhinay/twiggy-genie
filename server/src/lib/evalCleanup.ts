import { pool } from "../db/pool.js";

const EVERY_MS = 10 * 60 * 1000;
let lastRun = 0;

/**
 * Deletes eval users older than 24h (their carts, confirmations and orders cascade).
 * Called opportunistically when new eval tokens are minted, at most once per 10 minutes unless forced.
 */
export async function cleanupStaleEvalUsers(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - lastRun < EVERY_MS) return 0;
  lastRun = now;
  const r = await pool.query("DELETE FROM users WHERE is_eval = TRUE AND created_at < now() - interval '24 hours'");
  return r.rowCount ?? 0;
}