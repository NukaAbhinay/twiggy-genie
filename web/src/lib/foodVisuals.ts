/**
 * Curated food photography per cuisine (Unsplash) with a rich gradient + emoji fallback, so a card can
 * never show a broken image. Photos are picked deterministically from a hash of the restaurant or dish id.
 */
export const CUISINE_NAMES = ["South Indian", "North Indian", "Chinese", "Biryani", "Street Food", "Healthy", "Desserts", "Seafood"] as const;
export type CuisineName = (typeof CUISINE_NAMES)[number];

interface Visual { emoji: string; gradient: string; photos: string[] }

const VISUALS: Record<CuisineName, Visual> = {
  "South Indian": {
    emoji: "🥞", gradient: "linear-gradient(135deg,#f9d976 0%,#f39f86 100%)",
    photos: ["photo-1668236543090-82eba5ee5976", "photo-1630383249896-424e482df921", "photo-1589301760014-d929f3979dbc"],
  },
  "North Indian": {
    emoji: "🫓", gradient: "linear-gradient(135deg,#f6a35c 0%,#b8411b 100%)",
    photos: ["photo-1585937421612-70a008356fbe", "photo-1565557623262-b51c2513a641", "photo-1631452180519-c014fe946bc7", "photo-1603894584373-5ac82b2ae398"],
  },
  Chinese: {
    emoji: "🥡", gradient: "linear-gradient(135deg,#f4845f 0%,#8c1c13 100%)",
    photos: ["photo-1585032226651-759b368d7246", "photo-1563245372-f21724e3856d", "photo-1525755662778-989d0524087e", "photo-1512058564366-18510be2db19"],
  },
  Biryani: {
    emoji: "🍛", gradient: "linear-gradient(135deg,#ffc971 0%,#e07a1f 55%,#9c3d0b 100%)",
    photos: ["photo-1563379091339-03b21ab4a4f8", "photo-1633945274405-b6c8069047b0", "photo-1589302168068-964664d93dc0", "photo-1642821373181-696a54913e93"],
  },
  "Street Food": {
    emoji: "🥙", gradient: "linear-gradient(135deg,#ffb347 0%,#e8590c 100%)",
    photos: ["photo-1601050690597-df0568f70950", "photo-1606491956689-2ea866880c84", "photo-1555939594-58d7cb561ad1", "photo-1626776876729-bab4369a5a5a", "photo-1610192244261-3f33de3f55e4"],
  },
  Healthy: {
    emoji: "🥗", gradient: "linear-gradient(135deg,#a8e063 0%,#2f8f4e 100%)",
    photos: ["photo-1512621776951-a57141f2eefd", "photo-1540189549336-e6e99c3679fe", "photo-1546069901-ba9599a7e63c", "photo-1490645935967-10de6ba17061"],
  },
  Desserts: {
    emoji: "🍰", gradient: "linear-gradient(135deg,#ff9a9e 0%,#a1467d 100%)",
    photos: ["photo-1563805042-7684c019e1cb", "photo-1551024601-bec78aea704b", "photo-1488477181946-6428a0291777", "photo-1578985545062-69928b1d9587"],
  },
  Seafood: {
    emoji: "🦐", gradient: "linear-gradient(135deg,#6dd5ed 0%,#2b6cb0 100%)",
    photos: ["photo-1559847844-5315695dadae", "photo-1519708227418-c8fd9a32b7a2", "photo-1565680018434-b513d5e5fd47", "photo-1551248429-40975aa4de74"],
  },
};

/** FNV-1a: small, stable, good enough to spread ids across a handful of photos. */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const asCuisine = (name?: string | null): CuisineName =>
  (CUISINE_NAMES as readonly string[]).includes(name ?? "") ? (name as CuisineName) : "North Indian";

export const cuisineVisual = (cuisine?: string | null) => VISUALS[asCuisine(cuisine)];

/** Photo URL for a restaurant or dish of this cuisine; `key` (an id) picks which photo, deterministically. */
export function foodPhoto(cuisine: string | null | undefined, key: string, width = 640): string {
  const { photos } = cuisineVisual(cuisine);
  const id = photos[hashStr(key) % photos.length];
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&h=${Math.round(width * 0.625)}&q=70`;
}

const DISH_RULES: [RegExp, CuisineName][] = [
  [/biryani|pulao|dum/i, "Biryani"],
  [/dosa|idli|vada|uttapam|sambar|upma|pongal|appam|rasam/i, "South Indian"],
  [/noodle|manchurian|fried rice|momo|hakka|schezwan|chilli|chowmein|spring roll|dumpling/i, "Chinese"],
  [/chaat|pav|puri|bhel|samosa|roll|kachori|tikki|dahi|wrap/i, "Street Food"],
  [/salad|bowl|smoothie|quinoa|oats|sprout|grilled veg|soup/i, "Healthy"],
  [/ice cream|cake|brownie|gulab|kulfi|halwa|jalebi|sundae|rasmalai|pastry|mousse|kheer|falooda|rabri/i, "Desserts"],
  [/fish|prawn|crab|squid|calamari|shrimp|lobster|seafood|pomfret|surmai/i, "Seafood"],
  [/paneer|dal|naan|roti|paratha|curry|masala|tikka|korma|butter|kadai|thali|chole|rajma/i, "North Indian"],
];

/** Cuisine implied by keywords in a dish name, or null when nothing matches. */
export function matchCuisine(name: string): CuisineName | null {
  for (const [re, c] of DISH_RULES) if (re.test(name)) return c;
  return null;
}

/** Best-guess cuisine for a dish: keywords in its name first, then the restaurant's cuisine. */
export function dishCuisine(name: string, restaurantCuisine?: string | null): CuisineName {
  return matchCuisine(name) ?? asCuisine(restaurantCuisine);
}

export function dishPhoto(name: string, id: string, restaurantCuisine?: string | null, width = 320): string {
  return foodPhoto(dishCuisine(name, restaurantCuisine), id, width);
}
