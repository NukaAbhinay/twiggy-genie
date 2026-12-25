import { createHash } from "node:crypto";
import { pool } from "../db/pool.js";
import { etaMinutes, haversineKm } from "../lib/geo.js";
import { sanitizeCatalogText } from "../lib/sanitize.js";
import { getUserProfile, withUserTx, type Queryable, type UserProfile } from "./db.js";
import { checkDish, type DishFacts } from "./guardrails.js";
import { fail, HIGH_VALUE_THRESHOLD_INR, MAX_QTY_PER_DISH, ok, type Result, type ServiceError } from "./types.js";

export interface CartLine extends DishFacts {
  qty: number;
  unit_price: number;
  line_total: number;
  spice_level: number;
  prep_minutes: number;
}

export interface CartRestaurant { id: string; name: string; is_open: boolean; lat: number; lng: number }

export interface CartState {
  restaurant: CartRestaurant | null;
  items: CartLine[];
  total_inr: number;
  eta_minutes: number | null;
  /** The user's profile default_budget (INR), or null. Only used for a non-blocking warning. */
  default_budget_inr: number | null;
}

export interface CartView {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: Omit<CartLine, "prep_minutes">[];
  item_count: number;
  subtotal_inr: number;
  total_inr: number;
  eta_minutes: number | null;
  requires_high_value_confirm: boolean;
  default_budget_inr: number | null;
  exceeds_budget: boolean;
  budget_warning: string | null;
}

/** Reads the user's cart with current dish/restaurant data. */
export async function loadCart(q: Queryable, user: UserProfile): Promise<CartState> {
  const { rows } = await q.query(
    `SELECT r.id AS rid, r.name AS rname, r.is_open, r.lat, r.lng, ci.qty,
            d.id, d.name, d.price, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.prep_minutes
       FROM carts c
       JOIN restaurants r ON r.id = c.restaurant_id
       JOIN cart_items ci ON ci.user_id = c.user_id
       JOIN dishes d ON d.id = ci.dish_id
      WHERE c.user_id = $1 ORDER BY d.id`,
    [user.id],
  );
  if (!rows.length) return { restaurant: null, items: [], total_inr: 0, eta_minutes: null, default_budget_inr: user.default_budget ?? null };
  const f = rows[0];
  const restaurant: CartRestaurant = { id: f.rid, name: sanitizeCatalogText(f.rname, 100).text, is_open: f.is_open, lat: f.lat, lng: f.lng };
  const items: CartLine[] = rows.map((r) => ({
    id: r.id, name: sanitizeCatalogText(r.name, 100).text, veg_type: r.veg_type, jain_friendly: r.jain_friendly,
    allergens: r.allergens, spice_level: r.spice_level, prep_minutes: r.prep_minutes,
    qty: r.qty, unit_price: r.price, line_total: r.price * r.qty,
  }));
  const km = user.lat != null && user.lng != null ? haversineKm(user.lat, user.lng, f.lat, f.lng) : 0;
  return {
    restaurant, items,
    total_inr: items.reduce((s, i) => s + i.line_total, 0),
    eta_minutes: etaMinutes(Math.max(...items.map((i) => i.prep_minutes)), km),
    default_budget_inr: user.default_budget ?? null,
  };
}

/** SHA-256 of sorted "dish_id:qty" pairs plus the total; binds a confirmation to an exact cart. */
export function cartHash(cart: Pick<CartState, "items" | "total_inr">): string {
  const lines = cart.items.map((i) => `${i.id}:${i.qty}`).sort().join(",");
  return createHash("sha256").update(`${lines}|${cart.total_inr}`).digest("hex");
}

/** Re-validates every line (open, diet, allergens) against the user's current profile. */
export function cartViolation(user: UserProfile, cart: CartState): ServiceError | null {
  if (!cart.restaurant) return null;
  for (const line of cart.items) {
    const v = checkDish(user, line, cart.restaurant);
    if (v) return v;
  }
  return null;
}

/**
 * Non-blocking budget signal. It is surfaced to the client and the agent but never used to reject an add,
 * so orders above the default budget (including above INR 2,000) keep working.
 */
export function budgetFields(c: Pick<CartState, "total_inr" | "default_budget_inr">) {
  const budget = c.default_budget_inr;
  const exceeds = budget !== null && c.total_inr > budget;
  return {
    default_budget_inr: budget,
    exceeds_budget: exceeds,
    budget_warning: exceeds ? `Cart total ₹${c.total_inr} exceeds your ₹${budget} default budget` : null,
  };
}

export const toCartView = (c: CartState): CartView => ({
  restaurant: c.restaurant && { id: c.restaurant.id, name: c.restaurant.name, is_open: c.restaurant.is_open },
  items: c.items.map(({ prep_minutes: _p, ...rest }) => rest),
  item_count: c.items.reduce((s, i) => s + i.qty, 0),
  subtotal_inr: c.total_inr,
  total_inr: c.total_inr,
  eta_minutes: c.eta_minutes,
  requires_high_value_confirm: c.total_inr > HIGH_VALUE_THRESHOLD_INR,
  ...budgetFields(c),
});

const validQty = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1;

export async function viewCart(userId: string): Promise<Result<CartView>> {
  const user = await getUserProfile(pool, userId);
  if (!user) return fail("USER_NOT_FOUND", "User not found.");
  return ok(toCartView(await loadCart(pool, user)));
}

async function loadDish(q: Queryable, dishId: string) {
  const { rows } = await q.query(
    `SELECT d.id, d.name, d.veg_type, d.jain_friendly, d.allergens, d.restaurant_id,
            r.name AS rname, r.is_open
       FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = $1`,
    [dishId.trim().toUpperCase()],
  );
  return rows[0] as (DishFacts & { restaurant_id: string; rname: string; is_open: boolean }) | undefined;
}

export function addToCart(userId: string, dishId: string, qty = 1): Promise<Result<CartView>> {
  if (!validQty(qty)) return Promise.resolve(fail("INVALID_INPUT", "qty must be a positive integer."));
  return withUserTx(userId, async (client, user) => {
    const dish = await loadDish(client, dishId);
    if (!dish) return fail("DISH_NOT_FOUND", `Dish ${dishId} not found.`);
    const violation = checkDish(user, dish, { id: dish.restaurant_id, name: dish.rname, is_open: dish.is_open });
    if (violation) return { ok: false, error: violation };

    const cart = (await client.query("SELECT restaurant_id FROM carts WHERE user_id = $1", [user.id])).rows[0];
    if (cart && cart.restaurant_id !== dish.restaurant_id) {
      return fail("MULTI_RESTAURANT_CART", "The cart already has items from another restaurant. Clear the cart first to order from a different restaurant.", {
        cart_restaurant_id: cart.restaurant_id, dish_restaurant_id: dish.restaurant_id,
      });
    }
    const existing = (await client.query("SELECT qty FROM cart_items WHERE user_id = $1 AND dish_id = $2", [user.id, dish.id])).rows[0]?.qty ?? 0;
    if (existing + qty > MAX_QTY_PER_DISH) {
      return fail("QUANTITY_LIMIT", `At most ${MAX_QTY_PER_DISH} of one dish per order.`, { current_qty: existing });
    }
    await client.query(
      `INSERT INTO carts (user_id, restaurant_id) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET updated_at = now()`, [user.id, dish.restaurant_id]);
    await client.query(
      `INSERT INTO cart_items (user_id, dish_id, qty) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET qty = cart_items.qty + EXCLUDED.qty`, [user.id, dish.id, qty]);
    return ok(toCartView(await loadCart(client, user)));
  });
}

/** Sets an absolute quantity ("make it two"). qty 0 removes the line. */
export function updateCartItem(userId: string, dishId: string, qty: number): Promise<Result<CartView>> {
  if (!Number.isInteger(qty) || qty < 0) return Promise.resolve(fail("INVALID_INPUT", "qty must be an integer >= 0."));
  if (qty > MAX_QTY_PER_DISH) return Promise.resolve(fail("QUANTITY_LIMIT", `At most ${MAX_QTY_PER_DISH} of one dish per order.`));
  return withUserTx(userId, async (client, user) => {
    const id = dishId.trim().toUpperCase();
    const item = (await client.query("SELECT 1 FROM cart_items WHERE user_id = $1 AND dish_id = $2", [user.id, id])).rowCount;
    if (!item) return fail("ITEM_NOT_IN_CART", `Dish ${id} is not in the cart.`);
    if (qty === 0) return ok(await removeLine(client, user, id));
    const dish = (await loadDish(client, id))!;
    const violation = checkDish(user, dish, { id: dish.restaurant_id, name: dish.rname, is_open: dish.is_open });
    if (violation) return { ok: false, error: violation };
    await client.query("UPDATE cart_items SET qty = $3 WHERE user_id = $1 AND dish_id = $2", [user.id, id, qty]);
    await client.query("UPDATE carts SET updated_at = now() WHERE user_id = $1", [user.id]);
    return ok(toCartView(await loadCart(client, user)));
  });
}

async function removeLine(client: Queryable, user: UserProfile, dishId: string): Promise<CartView> {
  await client.query("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2", [user.id, dishId]);
  // An empty cart must not keep its restaurant binding.
  await client.query(
    "DELETE FROM carts c WHERE c.user_id = $1 AND NOT EXISTS (SELECT 1 FROM cart_items WHERE user_id = c.user_id)", [user.id]);
  return toCartView(await loadCart(client, user));
}

export function removeFromCart(userId: string, dishId: string): Promise<Result<CartView>> {
  return withUserTx(userId, async (client, user) => {
    const id = dishId.trim().toUpperCase();
    const item = (await client.query("SELECT 1 FROM cart_items WHERE user_id = $1 AND dish_id = $2", [user.id, id])).rowCount;
    if (!item) return fail("ITEM_NOT_IN_CART", `Dish ${id} is not in the cart.`);
    return ok(await removeLine(client, user, id));
  });
}

export function clearCart(userId: string): Promise<Result<CartView>> {
  return withUserTx(userId, async (client, user) => {
    await client.query("DELETE FROM carts WHERE user_id = $1", [user.id]); // cart_items cascade
    return ok(toCartView(await loadCart(client, user)));
  });
}
/**
 * Single entry point for conversational edits (used by the MCP add_to_cart tool).
 *  - replace=false, quantity > 0: add that many; quantity < 0: remove that many; quantity = 0: remove the line.
 *  - replace=true: set the absolute quantity ("make it two"); 0 removes the line.
 * Adding or raising a quantity always goes through the diet/allergen/open-restaurant guardrails.
 */
export async function changeCartItem(userId: string, dishId: string, quantity: number, replace = false): Promise<Result<CartView>> {
  if (!Number.isInteger(quantity)) return fail("INVALID_INPUT", "quantity must be an integer.");
  const id = dishId.trim().toUpperCase();
  const cart = await viewCart(userId);
  if (!cart.ok) return cart;
  const have = cart.data.items.find((i) => i.id === id)?.qty ?? 0;
  const target = Math.max(0, replace ? quantity : quantity === 0 ? 0 : have + quantity);
  if (target === 0) return have === 0 ? fail("ITEM_NOT_IN_CART", `Dish ${id} is not in the cart.`) : removeFromCart(userId, id);
  return have === 0 ? addToCart(userId, id, target) : updateCartItem(userId, id, target);
}
