import { randomInt } from "node:crypto";
import { pool } from "../db/pool.js";
import { sanitizeCatalogText } from "../lib/sanitize.js";
import { addToCart, loadCart, viewCart, type CartView } from "./cart.js";
import { getUserProfile, type UserProfile } from "./db.js";
import { allergenConflicts, checkDish, dietAllows } from "./guardrails.js";
import { fail, MAX_QTY_PER_DISH, ok, type ErrorCode, type Result } from "./types.js";

/**
 * Group orders: a host shares a short link, friends (no account) add dishes for the host's restaurant, and the host
 * merges everything into their own cart. Friends can only ever add items to the host's cart-to-be; the host still
 * goes through preview_order, the explicit yes and place_order like any other order.
 */

// No 0/O/1/I so a code can be read aloud or typed from a screenshot.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_GUESTS = 20;
const MAX_ROWS = 200;

const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const normCode = (c: string) => c.trim().toUpperCase();

export interface GroupGuestItem { dish_id: string; name: string; veg_type: string; qty: number; unit_price: number; line_total: number }
export interface GroupGuest { guest_name: string; items: GroupGuestItem[]; subtotal_inr: number }
export interface GroupMenuDish {
  id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[];
  price: number; prep_minutes: number; rating: number;
  /** Whether the host's diet and allergens allow it. The reason is deliberately not disclosed to guests. */
  allowed_for_host: boolean;
}
export interface GroupView {
  code: string;
  share_path: string;
  status: string;
  restaurant: { id: string; name: string; city: string; cuisine: string; rating: number; is_open: boolean; open_hours: string };
  guests: GroupGuest[];
  items: (GroupGuestItem & { guest_name: string })[];
  guest_count: number;
  item_count: number;
  total_inr: number;
  menu?: GroupMenuDish[];
  created_at: string;
}

interface GroupRow { code: string; host_user_id: string; restaurant_id: string; status: string; created_at: Date }

async function loadGroup(code: string): Promise<GroupRow | null> {
  return (await pool.query("SELECT * FROM group_orders WHERE code = $1", [normCode(code)])).rows[0] ?? null;
}

async function loadRestaurant(id: string) {
  return (await pool.query(
    `SELECT id, name, city, cuisine, rating::float8 AS rating, is_open, open_hours FROM restaurants WHERE id = $1`, [id])).rows[0] as
    GroupView["restaurant"] | undefined;
}

async function buildView(g: GroupRow, host: UserProfile | null, withMenu: boolean): Promise<GroupView> {
  const r = (await loadRestaurant(g.restaurant_id))!;
  const rows = (await pool.query(
    `SELECT gi.guest_name, gi.dish_id, gi.qty, d.name, d.veg_type, d.price
       FROM group_order_items gi JOIN dishes d ON d.id = gi.dish_id
      WHERE gi.group_code = $1 ORDER BY gi.created_at, gi.id`, [g.code])).rows;

  const byGuest = new Map<string, GroupGuest>();
  const items: GroupView["items"] = [];
  for (const row of rows) {
    const item: GroupGuestItem = {
      dish_id: row.dish_id, name: sanitizeCatalogText(row.name, 100).text, veg_type: row.veg_type,
      qty: row.qty, unit_price: row.price, line_total: row.price * row.qty,
    };
    const key = row.guest_name.toLowerCase();
    const guest: GroupGuest = byGuest.get(key) ?? { guest_name: row.guest_name, items: [], subtotal_inr: 0 };
    guest.items.push(item);
    guest.subtotal_inr += item.line_total;
    byGuest.set(key, guest);
    items.push({ guest_name: guest.guest_name, ...item });
  }
  const guests = [...byGuest.values()];

  let menu: GroupMenuDish[] | undefined;
  if (withMenu) {
    const dishes = (await pool.query(
      `SELECT id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating::float8 AS rating
         FROM dishes WHERE restaurant_id = $1 ORDER BY id`, [g.restaurant_id])).rows;
    menu = dishes.map((d) => ({
      ...d,
      name: sanitizeCatalogText(d.name, 100).text,
      allowed_for_host: !host || (dietAllows(host.diet, d) && allergenConflicts(host.allergens, d.allergens).length === 0),
    }));
  }

  return {
    code: g.code, share_path: `/group/${g.code}`, status: g.status,
    restaurant: { ...r, name: sanitizeCatalogText(r.name, 100).text },
    guests, items, guest_count: guests.length,
    item_count: items.reduce((s, i) => s + i.qty, 0),
    total_inr: guests.reduce((s, x) => s + x.subtotal_inr, 0),
    ...(menu ? { menu } : {}),
    created_at: new Date(g.created_at).toISOString(),
  };
}

/** Host creates a group for an open restaurant (given, or the one in their current cart). */
export async function createGroup(userId: string, restaurantId?: string): Promise<Result<GroupView>> {
  const user = await getUserProfile(pool, userId);
  if (!user) return fail("USER_NOT_FOUND", "User not found.");

  let rid = restaurantId?.trim().toUpperCase();
  if (!rid) rid = (await loadCart(pool, user)).restaurant?.id;
  if (!rid) return fail("INVALID_INPUT", "Pass a restaurant_id, or add something to your cart first.");

  const r = await loadRestaurant(rid);
  if (!r) return fail("RESTAURANT_NOT_FOUND", `Restaurant ${rid} not found.`);
  if (!r.is_open) return fail("RESTAURANT_CLOSED", `${sanitizeCatalogText(r.name, 100).text} is currently closed.`, { restaurant_id: r.id });

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = newCode();
    const ins = await pool.query(
      `INSERT INTO group_orders (code, host_user_id, restaurant_id) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO NOTHING RETURNING *`, [code, userId, r.id]);
    if (ins.rows[0]) return ok(await buildView(ins.rows[0], user, false));
  }
  return fail("INVALID_INPUT", "Could not allocate a group code. Please try again.");
}

/** Public: anyone with the code can read the group, its menu and everyone's items. */
export async function getGroup(code: string): Promise<Result<GroupView>> {
  const g = await loadGroup(code);
  if (!g) return fail("GROUP_NOT_FOUND", "This group order does not exist.");
  const host = await getUserProfile(pool, g.host_user_id);
  return ok(await buildView(g, host, true));
}

// Guests only learn that a dish is not suitable, never which allergen or diet the host has.
const GUEST_MESSAGE: Partial<Record<ErrorCode, string>> = {
  ALLERGEN_CONFLICT: "This dish is not suitable for the host's dietary needs.",
  DIET_VIOLATION: "This dish is not suitable for the host's diet.",
};

/**
 * Public: set one guest's quantity of one dish (0 removes it). The host's diet, allergens and the restaurant's open
 * status are enforced here, so a friend cannot put something into the host's order that the host could not add.
 */
export async function setGuestItem(code: string, guestNameRaw: string, dishIdRaw: string, quantity: number): Promise<Result<GroupView>> {
  const guestName = guestNameRaw.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!guestName) return fail("INVALID_INPUT", "Please enter your name.");
  if (!Number.isInteger(quantity) || quantity < 0) return fail("INVALID_INPUT", "quantity must be an integer, 0 or more.");
  if (quantity > MAX_QTY_PER_DISH) return fail("QUANTITY_LIMIT", `At most ${MAX_QTY_PER_DISH} of one dish.`);

  const g = await loadGroup(code);
  if (!g) return fail("GROUP_NOT_FOUND", "This group order does not exist.");
  if (g.status !== "OPEN") return fail("GROUP_NOT_OPEN", "The host has already closed this group order.");

  const host = await getUserProfile(pool, g.host_user_id);
  const restaurant = await loadRestaurant(g.restaurant_id);
  if (!host || !restaurant) return fail("GROUP_NOT_FOUND", "This group order is no longer available.");

  const dishId = dishIdRaw.trim().toUpperCase();
  const dish = (await pool.query(
    "SELECT id, name, veg_type, jain_friendly, allergens, restaurant_id FROM dishes WHERE id = $1", [dishId])).rows[0];
  if (!dish || dish.restaurant_id !== g.restaurant_id) return fail("DISH_NOT_FOUND", "That dish is not on this restaurant's menu.");

  if (quantity > 0) {
    const violation = checkDish(host, dish, restaurant);
    if (violation) {
      return fail(violation.code, GUEST_MESSAGE[violation.code] ?? violation.message,
        violation.code === "RESTAURANT_CLOSED" ? { restaurant_id: restaurant.id } : undefined);
    }
    const stats = (await pool.query(
      `SELECT count(*)::int AS rows, count(DISTINCT lower(guest_name))::int AS guests,
              COALESCE(bool_or(lower(guest_name) = lower($2)), false) AS known
         FROM group_order_items WHERE group_code = $1`, [g.code, guestName])).rows[0];
    if (stats.rows >= MAX_ROWS || (!stats.known && stats.guests >= MAX_GUESTS)) {
      return fail("INVALID_INPUT", "This group order is full.");
    }
  }

  // A returning guest keeps the casing they first used ("asha" updates "Asha" rather than adding a second person).
  const known = (await pool.query(
    "SELECT guest_name FROM group_order_items WHERE group_code = $1 AND lower(guest_name) = lower($2) ORDER BY id LIMIT 1", [g.code, guestName])).rows[0]?.guest_name as string | undefined;
  const storedName = known ?? guestName;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM group_order_items WHERE group_code = $1 AND lower(guest_name) = lower($2) AND dish_id = $3", [g.code, guestName, dish.id]);
    if (quantity > 0) {
      await client.query("INSERT INTO group_order_items (group_code, guest_name, dish_id, qty) VALUES ($1, $2, $3, $4)", [g.code, storedName, dish.id, quantity]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return getGroup(g.code);
}

export interface MergeResult {
  cart: CartView;
  merged_items: number;
  skipped: { dish_id: string; code: string; message: string }[];
  group: { code: string; status: "MERGED" };
}

/**
 * Host only: adds every guest item to the host's own cart through the normal addToCart service (so the host's
 * guardrails apply again), then marks the group MERGED. The host still previews and confirms the order as usual.
 */
export async function mergeGroup(userId: string, code: string): Promise<Result<MergeResult>> {
  const g = await loadGroup(code);
  if (!g) return fail("GROUP_NOT_FOUND", "This group order does not exist.");
  if (g.host_user_id !== userId) return fail("NOT_GROUP_HOST", "Only the host can merge this group order.");
  if (g.status !== "OPEN") return fail("GROUP_NOT_OPEN", "This group order was already merged.");

  const lines = (await pool.query(
    "SELECT dish_id, sum(qty)::int AS qty FROM group_order_items WHERE group_code = $1 GROUP BY dish_id ORDER BY dish_id", [g.code])).rows as { dish_id: string; qty: number }[];
  if (!lines.length) return fail("INVALID_INPUT", "Nobody has added anything yet.");

  const user = await getUserProfile(pool, userId);
  if (!user) return fail("USER_NOT_FOUND", "User not found.");
  const cart = await loadCart(pool, user);
  if (cart.restaurant && cart.restaurant.id !== g.restaurant_id) {
    return fail("MULTI_RESTAURANT_CART", "Your cart has items from another restaurant. Clear it first, then merge the group order.", {
      cart_restaurant_id: cart.restaurant.id, group_restaurant_id: g.restaurant_id,
    });
  }

  // Claim the group first so a double click cannot add everything twice.
  const claimed = await pool.query("UPDATE group_orders SET status = 'MERGED' WHERE code = $1 AND status = 'OPEN' RETURNING code", [g.code]);
  if (!claimed.rowCount) return fail("GROUP_NOT_OPEN", "This group order was already merged.");

  const skipped: MergeResult["skipped"] = [];
  let merged = 0;
  for (const line of lines) {
    const r = await addToCart(userId, line.dish_id, line.qty);
    if (r.ok) merged++; else skipped.push({ dish_id: line.dish_id, code: r.error.code, message: r.error.message });
  }
  if (merged === 0) {
    await pool.query("UPDATE group_orders SET status = 'OPEN' WHERE code = $1", [g.code]); // nothing landed: let the host retry
    return fail(skipped[0].code as ErrorCode, skipped[0].message);
  }

  const after = await viewCart(userId);
  if (!after.ok) return after;
  return ok({ cart: after.data, merged_items: merged, skipped, group: { code: g.code, status: "MERGED" } });
}
