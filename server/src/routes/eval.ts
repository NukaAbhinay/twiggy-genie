import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { signToken } from "../lib/auth.js";
import { allergenListSchema, cityCenter, dietSchema } from "../lib/profile.js";

export const evalRouter = Router();

const bodySchema = z.object({
  diet: dietSchema,
  allergens: allergenListSchema.default([]),
  city: z.string().trim().min(1),
  budget: z.number().int().positive().optional(),
});

/** Creates a fresh, isolated user per call and returns a Bearer token usable on /mcp. */
evalRouter.post("/token", async (req, res) => {
  const b = bodySchema.parse(req.body);
  const c = await cityCenter(b.city);
  if (!c) return void res.status(400).json({ error: "unknown_city", city: b.city });
  const { rows } = await pool.query(
    `INSERT INTO users (name, address, city, lat, lng, diet, allergens, default_budget, is_eval)
     VALUES ('Eval User', $1, $2, $3, $4, $5, $6, $7, TRUE) RETURNING id`,
    [`Eval address, ${c.city}`, c.city, c.lat, c.lng, b.diet, b.allergens, b.budget ?? null],
  );
  res.status(201).json({ token: signToken(rows[0].id, "7d") });
});