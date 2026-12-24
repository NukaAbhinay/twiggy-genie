import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { PUBLIC_USER_COLUMNS, signToken } from "../lib/auth.js";
import { allergenListSchema, cityCenter, dietSchema } from "../lib/profile.js";

export const authRouter = Router();

const signupSchema = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(100).optional(),
  address: z.string().trim().min(1).max(300).optional(),
  city: z.string().trim().min(1).optional(),
  diet: dietSchema.default("nonveg"),
  allergens: allergenListSchema.default([]),
  default_budget: z.number().int().positive().optional(),
});

authRouter.post("/signup", async (req, res) => {
  const b = signupSchema.parse(req.body);
  let city: string | null = null, lat: number | null = null, lng: number | null = null;
  if (b.city) {
    const c = await cityCenter(b.city);
    if (!c) return void res.status(400).json({ error: "unknown_city", city: b.city });
    ({ city, lat, lng } = c);
  }
  const hash = await bcrypt.hash(b.password, 10);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, name, address, city, lat, lng, diet, allergens, default_budget)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${PUBLIC_USER_COLUMNS}`,
      [b.email, hash, b.name ?? null, b.address ?? null, city, lat, lng, b.diet, b.allergens, b.default_budget ?? null],
    );
    res.status(201).json({ token: signToken(rows[0].id), user: rows[0] });
  } catch (e: any) {
    if (e?.code === "23505") return void res.status(409).json({ error: "email_taken" });
    throw e;
  }
});

const loginSchema = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  password: z.string().min(1),
});

authRouter.post("/login", async (req, res) => {
  const b = loginSchema.parse(req.body);
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_USER_COLUMNS}, password_hash FROM users WHERE email = $1`, [b.email],
  );
  const u = rows[0];
  if (!u?.password_hash || !(await bcrypt.compare(b.password, u.password_hash))) {
    return void res.status(401).json({ error: "invalid_credentials" });
  }
  delete u.password_hash;
  res.json({ token: signToken(u.id), user: u });
});