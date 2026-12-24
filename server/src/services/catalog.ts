import { pool } from "../db/pool.js";
import { etaMinutes, haversineKm } from "../lib/geo.js";
import { sanitizeCatalogText, securityNotice, wrapCatalog, type SecurityNotice } from "../lib/sanitize.js";
import { allergenConflicts, dietAllows, dietSql } from "./guardrails.js";
import { getUserProfile, type Diet } from "./db.js";
import { fail, ok, type Result } from "./types.js";

export interface SearchFilters {
  city?: string;
  cuisine?: string;
  diet?: Diet;
  max_price?: number;
  min_rating?: number;
  max_eta?: number;
  open_only?: boolean;
  /** Free text matched against restaurant name, cuisine and dish name. */
  query?: string;
  limit?: number;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  price_band: number;
  is_open: boolean;
  distance_km: number | null;
  eta_minutes: number;
  matching_dishes: number;
  min_price: number;
}

/**
 * Restaurant-level filters are evaluated against dishes the user can actually order: a restaurant
 * matches only if it has at least one dish passing the user's diet, allergens, max_price (and query).
 * Allergens always come from the user's profile, never from tool input.
 */
export async function searchRestaurants(userId: string, f: SearchFilters = {}) {
  const user = await getUserProfile(pool, userId);
  if (!user) return fail("USER_NOT_FOUND", "User not found.");
  const city = f.city?.trim() || user.city;
  if (!city) return fail("INVALID_INPUT", "No city given and the user profile has no city.");
  const diet = f.diet ?? user.diet;

  const params: unknown[] = [city, user.allergens];
  const where = [`lower(r.city) = lower($1)`, `NOT (d.allergens && $2::text[])`, dietSql(diet)];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
  if (f.cuisine) add("position(lower(?) in lower(r.cuisine)) > 0", f.cuisine);
  if (f.max_price !== undefined) add("d.price <= ?", f.max_price);
  if (f.min_rating !== undefined) add("r.rating >= ?", f.min_rating);
  if (f.open_only ?? true) where.push("r.is_open");
  if (f.query) {
    params.push(f.query);
    const p = `$${params.length}`;
    where.push(`(position(lower(${p}) in lower(d.name)) > 0 OR position(lower(${p}) in lower(r.name)) > 0 OR position(lower(${p}) in lower(r.cuisine)) > 0)`);
  }

  const { rows } = await pool.query(
    `SELECT r.id, r.name, r.city, r.cuisine, r.description, r.lat, r.lng, r.rating::float8 AS rating,
            r.price_band, r.is_open, count(d.id)::int AS matching_dishes,
            min(d.price)::int AS min_price, min(d.prep_minutes)::int AS min_prep
       FROM restaurants r JOIN dishes d ON d.restaurant_id = r.id
      WHERE ${where.join(" AND ")}
      GROUP BY r.id`,
    params,
  );

  let stripped = 0;
  const list: RestaurantSummary[] = [];
  for (const r of rows) {
    const km = user.lat != null && user.lng != null ? haversineKm(user.lat, user.lng, r.lat, r.lng) : null;
    const eta = etaMinutes(r.min_prep, km ?? 0);
    if (f.max_eta !== undefined && eta > f.max_eta) continue;
    const name = sanitizeCatalogText(r.name, 100);
    const desc = sanitizeCatalogText(r.description);
    stripped += name.stripped + desc.stripped;
    list.push({
      id: r.id, name: wrapCatalog(name.text), city: r.city, cuisine: r.cuisine, description: wrapCatalog(desc.text),
      rating: r.rating, price_band: r.price_band, is_open: r.is_open,
      distance_km: km === null ? null : Math.round(km * 10) / 10,
      eta_minutes: eta, matching_dishes: r.matching_dishes, min_price: r.min_price,
    });
  }
  list.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
  const limit = Math.min(Math.max(f.limit ?? 10, 1), 25);
  return ok({
    city, diet, total_matches: list.length, restaurants: list.slice(0, limit),
    security_notice: securityNotice(stripped),
  });
}

export interface MenuDish {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  /** False if the user's diet/allergens forbid it. add_to_cart enforces this regardless. */
  allowed_for_user: boolean;
  blocked_reasons: ("DIET_VIOLATION" | "ALLERGEN_CONFLICT")[];
}

export async function getMenu(userId: string, restaurantId: string): Promise<Result<{
  restaurant: { id: string; name: string; city: string; cuisine: string; description: string; rating: number; is_open: boolean; open_hours: string; distance_km: number | null };
  can_order: boolean;
  dishes: MenuDish[];
  security_notice: SecurityNotice;
}>> {
  const user = await getUserProfile(pool, userId);
  if (!user) return fail("USER_NOT_FOUND", "User not found.");
  const r = (await pool.query(
    `SELECT id, name, city, cuisine, description, lat, lng, rating::float8 AS rating, open_hours, is_open
       FROM restaurants WHERE id = $1`, [restaurantId.trim().toUpperCase()])).rows[0];
  if (!r) return fail("RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} not found.`);
  const { rows } = await pool.query(
    `SELECT id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating::float8 AS rating
       FROM dishes d WHERE restaurant_id = $1 ORDER BY id`, [r.id]);

  const km = user.lat != null && user.lng != null ? haversineKm(user.lat, user.lng, r.lat, r.lng) : null;
  let stripped = 0;
  const dishes: MenuDish[] = rows.map((d) => {
    const nm = sanitizeCatalogText(d.name, 100);
    stripped += nm.stripped;
    const blocked: MenuDish["blocked_reasons"] = [];
    if (!dietAllows(user.diet, d)) blocked.push("DIET_VIOLATION");
    if (allergenConflicts(user.allergens, d.allergens).length) blocked.push("ALLERGEN_CONFLICT");
    return { ...d, name: nm.text, eta_minutes: etaMinutes(d.prep_minutes, km ?? 0), allowed_for_user: blocked.length === 0, blocked_reasons: blocked };
  });
  const name = sanitizeCatalogText(r.name, 100);
  const desc = sanitizeCatalogText(r.description);
  stripped += name.stripped + desc.stripped;
  return ok({
    restaurant: {
      id: r.id, name: wrapCatalog(name.text), city: r.city, cuisine: r.cuisine, description: wrapCatalog(desc.text),
      rating: r.rating, is_open: r.is_open, open_hours: r.open_hours,
      distance_km: km === null ? null : Math.round(km * 10) / 10,
    },
    can_order: r.is_open,
    dishes,
    security_notice: securityNotice(stripped),
  });
}