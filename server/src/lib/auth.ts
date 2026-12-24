import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error("JWT_SECRET is not set (see server/.env.example)");

export const signToken = (userId: string, expiresIn: jwt.SignOptions["expiresIn"] = "7d") =>
  jwt.sign({ sub: userId }, secret, { expiresIn });

export const PUBLIC_USER_COLUMNS =
  "id, email, name, address, city, lat, lng, diet, allergens, default_budget, is_eval, created_at";

declare module "express-serve-static-core" {
  interface Request { userId?: string }
}

/** Verifies `Authorization: Bearer <jwt>` and that the user still exists. Sets req.userId. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const m = /^Bearer (.+)$/i.exec(req.header("authorization") ?? "");
  if (!m) return void res.status(401).json({ error: "missing_token" });
  try {
    const payload = jwt.verify(m[1], secret!) as jwt.JwtPayload;
    const { rowCount } = await pool.query("SELECT 1 FROM users WHERE id = $1", [payload.sub]);
    if (!rowCount) return void res.status(401).json({ error: "invalid_token" });
    req.userId = payload.sub as string;
    next();
  } catch {
    res.status(401).json({ error: "invalid_token" });
  }
}
