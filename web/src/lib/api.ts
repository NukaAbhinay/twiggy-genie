export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"] as const;
export const DIETS = [
  { value: "veg", label: "Vegetarian" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-veg" },
] as const;
export const ALLERGENS = ["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"] as const;
export const allergenLabel = (a: string) => a.replace("_", " ");

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  default_budget: number | null;
}

export interface CartItem { id: string; name: string; qty: number; unit_price: number; line_total: number; veg_type: string; allergens: string[] }
export interface Cart {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: CartItem[];
  item_count: number;
  total_inr: number;
  eta_minutes: number | null;
  requires_high_value_confirm: boolean;
  /** Non-blocking: set when the cart total is above the profile's default budget. */
  default_budget_inr?: number | null;
  exceeds_budget?: boolean;
  budget_warning?: string | null;
}
export interface OrderView {
  order_id: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  is_final: boolean;
  restaurant_name: string;
  items: { dish_id: string; name: string; qty: number; unit_price: number }[];
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  created_at: string;
  /** Seconds since the order was placed, as of the server's last push (drives the delivery radar). */
  elapsed_seconds?: number;
}

const KEY = "twiggy_token";
export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : window.localStorage.getItem(KEY)),
  set: (t: string) => window.localStorage.setItem(KEY, t),
  clear: () => window.localStorage.removeItem(KEY),
};

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

/** Fetch helper for the Twiggy server. Normalizes the server's several error shapes into one message. */
export async function api<T>(path: string, opts: { token?: string | null; method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(`Cannot reach the Twiggy server at ${API_URL}. Is it running?`, 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = (data as any)?.error;
    const msg =
      typeof e === "string"
        ? ((data as any).issues?.map((i: any) => `${i.path}: ${i.message}`).join("; ") || e.replace(/_/g, " "))
        : e?.message ?? `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, typeof e === "object" ? e?.code : undefined);
  }
  return data as T;
}

export const PERSONAS = [
  { key: "veg-peanut", emoji: "🥗", title: "Veg + Peanut allergy", sub: "Bengaluru", body: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 } },
  { key: "jain", emoji: "🪷", title: "Jain", sub: "Mumbai", body: { diet: "jain", allergens: [], city: "Mumbai", budget: 400 } },
  { key: "nonveg-shellfish", emoji: "🍗", title: "Non-veg + Shellfish allergy", sub: "Chennai", body: { diet: "nonveg", allergens: ["shellfish"], city: "Chennai", budget: 700 } },
] as const;

export async function loginWithPersona(body: (typeof PERSONAS)[number]["body"]) {
  const { token } = await api<{ token: string }>("/api/eval/token", { method: "POST", body });
  const { user } = await api<{ user: User }>("/api/profile", { token });
  return { token, user };
}
export const CUISINES = ["South Indian", "Chinese", "Biryani", "Street Food", "Healthy", "Desserts", "North Indian", "Seafood"] as const;

export interface SecurityNotice { injection_detected: boolean; message: string }

export interface RestaurantSummary {
  id: string;
  name: string; // wrapped in <catalog_data> by the server
  city: string;
  cuisine: string;
  description: string; // wrapped in <catalog_data>
  rating: number;
  price_band: number;
  is_open: boolean;
  distance_km: number | null;
  eta_minutes: number;
  matching_dishes: number;
  min_price: number;
}

export interface SearchData {
  city: string;
  diet: string;
  total_matches: number;
  restaurants: RestaurantSummary[];
  security_notice: SecurityNotice;
}

export interface MenuDish {
  id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  allowed_for_user: boolean;
  blocked_reasons: string[];
}

export interface MenuData {
  restaurant: { id: string; name: string; city: string; cuisine: string; description: string; rating: number; is_open: boolean; open_hours: string; distance_km: number | null };
  can_order: boolean;
  dishes: MenuDish[];
  security_notice: SecurityNotice;
}

/** Server wraps untrusted catalog text in <catalog_data> tags for the model; the UI shows it plain. */
export const unwrapCatalog = (s: string) => s.replace(/<\/?catalog_data>/g, "").trim();

/** Direct cart add through the same server guardrails the MCP tool uses. */
export const addDishToCart = (token: string, dishId: string, quantity = 1) =>
  api<Cart>("/api/cart/items", { token, method: "POST", body: { dish_id: dishId, quantity } });
// ---------- group orders (shared link) ----------
export interface GroupGuestItem { dish_id: string; name: string; veg_type: string; qty: number; unit_price: number; line_total: number }
export interface GroupGuest { guest_name: string; items: GroupGuestItem[]; subtotal_inr: number }
export interface GroupMenuDish {
  id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; spice_level: number; allergens: string[];
  price: number; prep_minutes: number; rating: number; allowed_for_host: boolean;
}
export interface GroupView {
  code: string;
  share_path: string;
  status: "OPEN" | "MERGED";
  restaurant: { id: string; name: string; city: string; cuisine: string; rating: number; is_open: boolean; open_hours: string };
  guests: GroupGuest[];
  items: (GroupGuestItem & { guest_name: string })[];
  guest_count: number;
  item_count: number;
  total_inr: number;
  menu?: GroupMenuDish[];
  created_at: string;
}