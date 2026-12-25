import type pg from "pg";
import { pool } from "../db/pool.js";
import { fail, type Result } from "./types.js";

export type Queryable = pg.Pool | pg.PoolClient;
export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export interface UserProfile {
  id: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  diet: Diet;
  allergens: string[];
  default_budget: number | null;
}

const USER_COLS = "id, address, city, lat, lng, diet, allergens, default_budget";

export async function getUserProfile(q: Queryable, userId: string): Promise<UserProfile | null> {
  const { rows } = await q.query(`SELECT ${USER_COLS} FROM users WHERE id = $1`, [userId]);
  return rows[0] ?? null;
}

/**
 * Runs `fn` in a transaction holding a row lock on the user, which serializes all of that user's
 * cart/order mutations. Commits on `ok`, rolls back on a failed Result or a thrown error.
 */
export async function withUserTx<T>(
  userId: string,
  fn: (client: pg.PoolClient, user: UserProfile) => Promise<Result<T>>,
): Promise<Result<T>> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`SELECT ${USER_COLS} FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    if (!rows[0]) { await client.query("ROLLBACK"); return fail("USER_NOT_FOUND", "User not found."); }
    const res = await fn(client, rows[0]);
    await client.query(res.ok ? "COMMIT" : "ROLLBACK");
    return res;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}