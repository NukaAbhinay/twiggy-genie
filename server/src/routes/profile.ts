import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { PUBLIC_USER_COLUMNS, requireAuth } from "../lib/auth.js";
import { allergenListSchema, cityCenter, dietSchema } from "../lib/profile.js";

export const profileRouter = Router();
profileRouter.use(requireAuth);

profileRouter.get("/", async (req, res) => {
  const { rows } = await pool.query(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = $1`, [req.userId]);
  res.json({ user: rows[0] });
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().min(1).max(300),
  city: z.string().trim().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  diet: dietSchema,
  allergens: allergenListSchema,
  default_budget: z.number().int().positive().nullable(),
}).partial().strict();

profileRouter.patch("/", async (req, res) => {
  const b = patchSchema.parse(req.body);
  const set: Record<string, unknown> = { ...b };
  if (b.city !== undefined) {
    const c = await cityCenter(b.city);
    if (!c) return void res.status(400).json({ error: "unknown_city", city: b.city });
    set.city = c.city;
    // Re-center on the new city unless the caller supplied explicit coordinates.
    if (b.lat === undefined && b.lng === undefined) { set.lat = c.lat; set.lng = c.lng; }
  }
  const keys = Object.keys(set);
  if (!keys.length) return void res.status(400).json({ error: "empty_update" });
  const { rows } = await pool.query(
    `UPDATE users SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")}
      WHERE id = $${keys.length + 1} RETURNING ${PUBLIC_USER_COLUMNS}`,
    [...keys.map((k) => set[k]), req.userId],
  );
  res.json({ user: rows[0] });
});