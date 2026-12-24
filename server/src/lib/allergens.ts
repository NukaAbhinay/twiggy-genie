export const ALLERGENS = ["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

const GROUPS: Record<Allergen, string[]> = {
  gluten: ["gluten", "wheat", "maida", "barley", "rye", "semolina", "suji"],
  tree_nut: ["tree_nut", "nut", "almond", "cashew", "walnut", "pistachio", "hazelnut", "pecan", "pine_nut", "kaju", "badam"],
  peanut: ["peanut", "groundnut", "moongphali"],
  soy: ["soy", "soya", "soybean", "tofu", "edamame", "tempeh"],
  dairy: ["dairy", "milk", "lactose", "cheese", "paneer", "butter", "ghee", "cream", "curd", "yogurt", "yoghurt", "whey", "dahi"],
  egg: ["egg", "eggs", "omelette", "omelet"],
  shellfish: ["shellfish", "shrimp", "prawn", "crab", "lobster", "crustacean", "mollusc", "mollusk", "clam", "oyster", "mussel", "squid"],
};

const LOOKUP = new Map<string, Allergen>();
for (const [canon, words] of Object.entries(GROUPS) as [Allergen, string[]][]) {
  for (const w of words) LOOKUP.set(w.replace(/_/g, ""), canon);
}

/**
 * Normalizes free-form allergen text ("Tree Nuts", "peanuts", "lactose", "prawns") to a canonical
 * allergen; null if unrecognized. Handles case, spaces/hyphens/underscores and simple plurals.
 */
export function normalizeAllergen(input: string): Allergen | null {
  const key = input.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (!key) return null;
  const candidates = [key, key.replace(/(es|s)$/, ""), key.replace(/s$/, "")];
  for (const c of candidates) {
    const hit = LOOKUP.get(c);
    if (hit) return hit;
  }
  return null;
}