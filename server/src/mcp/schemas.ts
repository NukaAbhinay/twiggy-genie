import { z } from "zod";
import { normalizeDiet } from "../lib/normalize.js";

// ---------- inputs (strict: unknown keys such as delivery_address are rejected) ----------
export const searchRestaurantsInput = z.strictObject({
  city: z.string().min(1).optional().describe("City name. Defaults to the user's profile city."),
  cuisine: z.string().min(1).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional().describe("Defaults to the user's profile diet."),
  max_price: z.number().int().positive().optional().describe("Max dish price in INR."),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta: z.number().int().positive().optional().describe("Max delivery ETA in minutes."),
  open_only: z.boolean().optional().describe("Only open restaurants. Default true."),
  query: z.string().min(1).optional().describe("Free text matched against restaurant name, cuisine and dish name."),
  dish_query: z.string().min(1).optional().describe('Only dishes whose name contains this text, e.g. "biryani". Results then list those dishes under top_dishes.'),
  limit: z.number().int().min(1).max(25).optional(),
});

export const getMenuInput = z.strictObject({ restaurant_id: z.string().min(1).describe('e.g. "R001"') });

export const addToCartInput = z.strictObject({
  dish_id: z.string().min(1).describe('e.g. "D0001"'),
  quantity: z.number().int().min(-20).max(20).default(1)
    .describe("Positive adds that many, negative removes that many, 0 removes the dish. With replace_quantity=true it is the new absolute quantity."),
  replace_quantity: z.boolean().default(false)
    .describe('Set the absolute quantity instead of adding to it (use for "make it two").'),
});

export const placeOrderInput = z.strictObject({
  confirmation_id: z.string().min(1).describe("From preview_order. Single use, expires in 5 minutes."),
  high_value_confirmed: z.boolean().optional()
    .describe("Required (true) when the total exceeds INR 2000, and only after the user re-confirmed that amount."),
});

export const orderIdInput = z.strictObject({ order_id: z.string().min(1).describe('e.g. "ORD-1A2B3C4D"') });

// ---------- outputs ----------
const securityNotice = z.object({ injection_detected: z.boolean(), message: z.string() });

const errorShape = z.object({
  code: z.string().describe("Stable machine-readable error code, e.g. ALLERGEN_CONFLICT"),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

const cartItem = z.object({
  id: z.string(), name: z.string(), veg_type: z.string(), jain_friendly: z.boolean(),
  allergens: z.array(z.string()), spice_level: z.number(),
  qty: z.number(), unit_price: z.number(), line_total: z.number(),
});

export const cartView = z.object({
  restaurant: z.object({ id: z.string(), name: z.string(), is_open: z.boolean() }).nullable(),
  items: z.array(cartItem),
  item_count: z.number(),
  subtotal_inr: z.number(),
  total_inr: z.number(),
  eta_minutes: z.number().nullable(),
  default_budget_inr: z.number().nullable().describe("The user's profile default budget in INR, or null."),
  exceeds_budget: z.boolean().describe("True when the total is above the default budget. A soft warning only: nothing is blocked."),
  budget_warning: z.string().nullable(),
  requires_high_value_confirm: z.boolean(),
});

const topDish = z.object({
  id: z.string(), name: z.string(), veg_type: z.string(), jain_friendly: z.boolean(), spice_level: z.number(),
  allergens: z.array(z.string()), price: z.number(), prep_minutes: z.number(), rating: z.number(), allowed_for_user: z.boolean(),
});

const restaurantSummary = z.object({
  id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(),
  rating: z.number(), price_band: z.number(), is_open: z.boolean(), distance_km: z.number().nullable(),
  eta_minutes: z.number(), matching_dishes: z.number(), min_price: z.number(),
  top_dishes: z.array(topDish).describe("Up to 3 dishes the user can order (diet and allergens already applied). Add them directly with add_to_cart."),
});

export const searchData = z.object({
  city: z.string(), diet: z.string(), total_matches: z.number(),
  restaurants: z.array(restaurantSummary), security_notice: securityNotice,
});

const menuDish = z.object({
  id: z.string(), name: z.string(), veg_type: z.string(), jain_friendly: z.boolean(), spice_level: z.number(),
  allergens: z.array(z.string()), price: z.number(), prep_minutes: z.number(), eta_minutes: z.number(),
  rating: z.number(), allowed_for_user: z.boolean(), blocked_reasons: z.array(z.string()),
});

export const menuData = z.object({
  restaurant: z.object({
    id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(),
    rating: z.number(), is_open: z.boolean(), open_hours: z.string(), distance_km: z.number().nullable(),
  }),
  can_order: z.boolean(),
  dishes: z.array(menuDish),
  security_notice: securityNotice,
});

export const previewData = z.object({
  confirmation_id: z.string(), expires_at: z.string(), cart: cartView, total_inr: z.number(),
  eta_minutes: z.number(), delivery_address: z.string(), requires_high_value_confirm: z.boolean(), next_step: z.string(),
  default_budget_inr: z.number().nullable(), exceeds_budget: z.boolean(), budget_warning: z.string().nullable(),
});

const orderItem = z.object({ dish_id: z.string(), name: z.string(), qty: z.number(), unit_price: z.number() });

export const placedData = z.object({
  order_id: z.string(), status: z.string(), restaurant_name: z.string(), items: z.array(orderItem),
  total_inr: z.number(), eta_minutes: z.number(), delivery_address: z.string(),
});

export const orderData = z.object({
  order_id: z.string(), status: z.string(), is_final: z.boolean(), restaurant_name: z.string(),
  items: z.array(orderItem), total_inr: z.number(), eta_minutes: z.number(), delivery_address: z.string(),
  created_at: z.string(), elapsed_seconds: z.number(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
});

/** Every tool returns { ok, data } on success or { ok: false, error } (also flagged isError). */
export const envelope = <T extends z.ZodType>(data: T) => ({
  ok: z.boolean(),
  data: data.optional(),
  error: errorShape.optional(),
});
// ---------- tolerant argument aliases ----------
// Applied to the raw JSON-RPC body before validation, so the JSON Schemas shown to LLMs stay clean while
// scripted clients may use snake_case/camelCase variants. Unknown keys (for example delivery_address or
// address on place_order) are NOT aliased and are still rejected by the strict schemas above.
const ARG_ALIASES: Record<string, Record<string, string>> = {
  get_menu: { id: "restaurant_id", restaurantId: "restaurant_id" },
  add_to_cart: { qty: "quantity", item_id: "dish_id", dishId: "dish_id", replaceQuantity: "replace_quantity" },
  place_order: { confirmationId: "confirmation_id", highValueConfirmed: "high_value_confirmed" },
  track_order: { orderId: "order_id" },
  cancel_order: { orderId: "order_id" },
};

function aliasOne(msg: any): any {
  if (!msg || msg.method !== "tools/call" || typeof msg.params?.name !== "string") return msg;
  const args = msg.params.arguments;
  if (!args || typeof args !== "object" || Array.isArray(args)) return msg;
  const out: Record<string, unknown> = { ...args };
  for (const [alias, canonical] of Object.entries(ARG_ALIASES[msg.params.name] ?? {})) {
    if (alias in out && !(canonical in out)) { out[canonical] = out[alias]; delete out[alias]; }
  }
  if (msg.params.name === "search_restaurants" && typeof out.diet === "string") {
    out.diet = normalizeDiet(out.diet) ?? out.diet;
  }
  return { ...msg, params: { ...msg.params, arguments: out } };
}

export const applyToolAliases = (body: unknown): unknown => (Array.isArray(body) ? body.map(aliasOne) : aliasOne(body));
