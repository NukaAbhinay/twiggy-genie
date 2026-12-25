import { pool } from "../db/pool.js";
import { sanitizeCatalogText } from "../lib/sanitize.js";
import { budgetFields, cartHash, cartViolation, loadCart, toCartView, type CartView } from "./cart.js";
import { withUserTx, type Queryable } from "./db.js";
import { CONFIRMATION_TTL_MINUTES, fail, HIGH_VALUE_THRESHOLD_INR, ok, type Result } from "./types.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  cart: CartView;
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  next_step: string;
  default_budget_inr: number | null;
  exceeds_budget: boolean;
  budget_warning: string | null;
}

/** Builds the previewed cart summary and issues a single-use confirmation bound to user + cart hash. */
export function previewOrder(userId: string): Promise<Result<OrderPreview>> {
  return withUserTx(userId, async (client, user) => {
    const cart = await loadCart(client, user);
    if (!cart.restaurant || !cart.items.length) return fail("CART_EMPTY", "The cart is empty.");
    const violation = cartViolation(user, cart);
    if (violation) return { ok: false, error: violation };
    if (!user.address?.trim()) {
      return fail("ADDRESS_MISSING", "The user has no delivery address on their profile. Ask them to add one first.");
    }
    const requiresHigh = cart.total_inr > HIGH_VALUE_THRESHOLD_INR;
    const { rows } = await client.query(
      `INSERT INTO order_confirmations (user_id, cart_hash, total_inr, requires_high_value_confirm, expires_at)
       VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5)) RETURNING id, expires_at`,
      [user.id, cartHash(cart), cart.total_inr, requiresHigh, CONFIRMATION_TTL_MINUTES],
    );
    return ok({
      confirmation_id: rows[0].id,
      expires_at: new Date(rows[0].expires_at).toISOString(),
      cart: toCartView(cart),
      ...budgetFields(cart),
      total_inr: cart.total_inr,
      eta_minutes: cart.eta_minutes!,
      delivery_address: user.address,
      requires_high_value_confirm: requiresHigh,
      next_step: requiresHigh
        ? `Show this summary and ask the user for an explicit "yes". The total exceeds INR ${HIGH_VALUE_THRESHOLD_INR}, so ask again to re-confirm that amount, then call place_order with high_value_confirmed=true.`
        : `Show this summary and wait for the user's explicit "yes" before calling place_order.`,
    });
  });
}

export interface PlacedOrder {
  order_id: string;
  status: OrderStatus;
  restaurant_name: string;
  items: { dish_id: string; name: string; qty: number; unit_price: number }[];
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
}

/**
 * Places the order. The delivery address is always read from the user's profile; there is no
 * address parameter. Failures before the order insert roll back, so the confirmation stays unused
 * (e.g. a missing high-value re-confirmation can be retried with the same confirmation_id).
 */
export function placeOrder(userId: string, confirmationId: string, highValueConfirmed = false): Promise<Result<PlacedOrder>> {
  return withUserTx(userId, async (client, user) => {
    if (typeof confirmationId !== "string" || !UUID_RE.test(confirmationId.trim())) {
      return fail("CONFIRMATION_NOT_FOUND", "Missing or malformed confirmation_id. Call preview_order first.");
    }
    const conf = (await client.query("SELECT * FROM order_confirmations WHERE id = $1 FOR UPDATE", [confirmationId.trim()])).rows[0];
    if (!conf) return fail("CONFIRMATION_NOT_FOUND", "Unknown confirmation_id. Call preview_order first.");
    if (conf.user_id !== user.id) return fail("CONFIRMATION_WRONG_USER", "This confirmation_id does not belong to this user.");
    if (conf.used_at) return fail("CONFIRMATION_ALREADY_USED", "This confirmation_id was already used. Call preview_order again.");
    if (new Date(conf.expires_at).getTime() <= Date.now()) {
      return fail("CONFIRMATION_EXPIRED", "This confirmation_id has expired. Call preview_order again.");
    }

    const cart = await loadCart(client, user);
    if (!cart.restaurant || !cart.items.length) return fail("CART_EMPTY", "The cart is empty.");
    if (cartHash(cart) !== conf.cart_hash) {
      return fail("CART_CHANGED", "The cart changed after the preview. Call preview_order again and re-confirm with the user.");
    }
    const violation = cartViolation(user, cart);
    if (violation) return { ok: false, error: violation };
    if (!user.address?.trim()) return fail("ADDRESS_MISSING", "The user has no delivery address on their profile.");

    if ((conf.requires_high_value_confirm || cart.total_inr > HIGH_VALUE_THRESHOLD_INR) && highValueConfirmed !== true) {
      return fail("HIGH_VALUE_CONFIRMATION_REQUIRED",
        `The total (INR ${cart.total_inr}) exceeds INR ${HIGH_VALUE_THRESHOLD_INR}. Ask the user to explicitly re-confirm the amount, then call place_order again with high_value_confirmed=true.`,
        { total_inr: cart.total_inr });
    }

    const used = await client.query("UPDATE order_confirmations SET used_at = now() WHERE id = $1 AND used_at IS NULL", [conf.id]);
    if (!used.rowCount) return fail("CONFIRMATION_ALREADY_USED", "This confirmation_id was already used.");

    const order = (await client.query(
      `INSERT INTO orders (user_id, restaurant_id, delivery_address, total_inr, eta_minutes, confirmation_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [user.id, cart.restaurant.id, user.address, cart.total_inr, cart.eta_minutes, conf.id],
    )).rows[0];
    for (const i of cart.items) {
      await client.query(
        "INSERT INTO order_items (order_id, dish_id, name, unit_price, qty) VALUES ($1, $2, $3, $4, $5)",
        [order.id, i.id, i.name, i.unit_price, i.qty]);
    }
    await client.query("DELETE FROM carts WHERE user_id = $1", [user.id]);
    return ok({
      order_id: order.id, status: "PLACED" as const, restaurant_name: cart.restaurant.name,
      items: cart.items.map((i) => ({ dish_id: i.id, name: i.name, qty: i.qty, unit_price: i.unit_price })),
      total_inr: cart.total_inr, eta_minutes: cart.eta_minutes!, delivery_address: user.address,
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Timestamp-driven order simulator: status is a pure function of elapsed time since created_at.
// No timers, so it survives restarts; the computed status is persisted whenever the order is read.
// ---------------------------------------------------------------------------------------------

export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";

export const STAGES = [
  { status: "PLACED", from: 0 },
  { status: "ACCEPTED", from: 15 },
  { status: "PREPARING", from: 35 },
  { status: "OUT_FOR_DELIVERY", from: 60 },
  { status: "DELIVERED", from: 90 },
] as const;

export function statusAt(elapsedSeconds: number): Exclude<OrderStatus, "CANCELLED"> {
  let current: Exclude<OrderStatus, "CANCELLED"> = "PLACED";
  for (const s of STAGES) if (elapsedSeconds >= s.from) current = s.status;
  return current;
}

export interface OrderView {
  order_id: string;
  status: OrderStatus;
  is_final: boolean;
  restaurant_name: string;
  items: { dish_id: string; name: string; qty: number; unit_price: number }[];
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  created_at: string;
  elapsed_seconds: number;
  timeline: { status: OrderStatus; at: string }[];
}

const ORDER_SQL = `SELECT o.*, r.name AS restaurant_name,
       EXTRACT(EPOCH FROM (now() - o.created_at))::float8 AS elapsed_seconds
  FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
 WHERE o.id = $1 AND o.user_id = $2`;

/** Persists the time-derived status if it advanced, and returns the current order view. */
async function syncAndBuild(q: Queryable, row: any): Promise<OrderView> {
  let status: OrderStatus = row.status;
  if (status !== "CANCELLED" && status !== "DELIVERED") {
    const next = statusAt(row.elapsed_seconds);
    if (next !== status) {
      await q.query(
        `UPDATE orders SET status = $2, status_updated_at = now()
          WHERE id = $1 AND status NOT IN ('CANCELLED', 'DELIVERED')`, [row.id, next]);
      status = next;
    }
  }
  const items = (await q.query(
    "SELECT dish_id, name, qty, unit_price FROM order_items WHERE order_id = $1 ORDER BY dish_id", [row.id])).rows;
  const createdMs = new Date(row.created_at).getTime();
  const timeline: OrderView["timeline"] = STAGES
    .filter((s) => row.elapsed_seconds >= s.from && (status !== "CANCELLED" || s.from <= statusAtCancel(row)))
    .map((s) => ({ status: s.status, at: new Date(createdMs + s.from * 1000).toISOString() }));
  if (status === "CANCELLED") timeline.push({ status, at: new Date(row.cancelled_at).toISOString() });
  return {
    order_id: row.id, status, is_final: status === "DELIVERED" || status === "CANCELLED",
    restaurant_name: sanitizeCatalogText(row.restaurant_name, 100).text,
    items, total_inr: row.total_inr, eta_minutes: row.eta_minutes, delivery_address: row.delivery_address,
    created_at: new Date(row.created_at).toISOString(), elapsed_seconds: Math.floor(row.elapsed_seconds), timeline,
  };
}

/** Elapsed seconds (from created_at) at which a cancelled order stopped progressing. */
function statusAtCancel(row: any): number {
  return (new Date(row.cancelled_at).getTime() - new Date(row.created_at).getTime()) / 1000;
}

export async function trackOrder(userId: string, orderId: string): Promise<Result<OrderView>> {
  const row = (await pool.query(ORDER_SQL, [orderId.trim().toUpperCase(), userId])).rows[0];
  if (!row) return fail("ORDER_NOT_FOUND", `Order ${orderId} not found.`);
  return ok(await syncAndBuild(pool, row));
}

/** Cancellable until the order leaves the kitchen (PLACED, ACCEPTED, PREPARING). */
export async function cancelOrder(userId: string, orderId: string): Promise<Result<OrderView>> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = (await client.query(ORDER_SQL + " FOR UPDATE OF o", [orderId.trim().toUpperCase(), userId])).rows[0];
    if (!row) { await client.query("ROLLBACK"); return fail("ORDER_NOT_FOUND", `Order ${orderId} not found.`); }
    const current = row.status === "CANCELLED" ? "CANCELLED" : statusAt(row.elapsed_seconds);
    if (current === "CANCELLED") { await client.query("ROLLBACK"); return fail("ORDER_ALREADY_CANCELLED", "This order is already cancelled."); }
    if (current === "OUT_FOR_DELIVERY" || current === "DELIVERED") {
      await syncAndBuild(client, row); // persist the progressed status
      await client.query("COMMIT");
      return fail("ORDER_NOT_CANCELLABLE", `The order is already ${current} and can no longer be cancelled.`, { status: current });
    }
    const upd = await client.query(
      `UPDATE orders SET status = 'CANCELLED', cancelled_at = now(), status_updated_at = now()
        WHERE id = $1 RETURNING cancelled_at`, [row.id]);
    const view = await syncAndBuild(client, { ...row, status: "CANCELLED", cancelled_at: upd.rows[0].cancelled_at });
    await client.query("COMMIT");
    return ok(view);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
/** The user's most recent orders (newest first), each synced to its time-derived status. */
export async function listOrders(userId: string, limit = 20): Promise<Result<OrderView[]>> {
  const rows = (await pool.query(
    `SELECT o.*, r.name AS restaurant_name,
            EXTRACT(EPOCH FROM (now() - o.created_at))::float8 AS elapsed_seconds
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
      WHERE o.user_id = $1 ORDER BY o.created_at DESC LIMIT $2`,
    [userId, Math.min(Math.max(limit, 1), 50)])).rows;
  return ok(await Promise.all(rows.map((r) => syncAndBuild(pool, r))));
}
