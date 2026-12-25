import { z } from "zod";
import { pool } from "../db/pool.js";
import { ALLERGENS, normalizeAllergen } from "./allergens.js";
import { normalizeCity, normalizeDiet } from "./normalize.js";

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;

/** Accepts "Vegetarian", "non-veg", "ovo-veg", "jain veg" and the canonical values, case-insensitively. */
export const dietSchema = z.preprocess(
  (v) => (typeof v === "string" ? (normalizeDiet(v) ?? v.trim().toLowerCase()) : v),
  z.enum(DIETS),
);

/** Accepts free-form allergen strings, normalizes, rejects unknown ones (never silently drops a safety constraint). */
export const allergenListSchema = z.array(z.string()).transform((list, ctx) => {
  const out = new Set<string>();
  for (const raw of list) {
    const a = normalizeAllergen(raw);
    if (!a) {
      ctx.addIssue({ code: "custom", message: `Unknown allergen "${raw}". Allowed: ${ALLERGENS.join(", ")}` });
      return z.NEVER;
    }
    out.add(a);
  }
  return [...out];
});

/** City center = average lat/lng of that city's restaurants. Case-insensitive; null if the city is unknown. */
export async function cityCenter(city: string): Promise<{ city: string; lat: number; lng: number } | null> {
  const { rows } = await pool.query(
    `SELECT min(city) AS city, avg(lat)::float8 AS lat, avg(lng)::float8 AS lng
       FROM restaurants WHERE lower(city) = lower($1)
     HAVING count(*) > 0`,
    [normalizeCity(city)],
  );
  return rows[0] ?? null;
}
