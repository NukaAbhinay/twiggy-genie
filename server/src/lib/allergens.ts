export const ALLERGENS = ["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

const SYNONYMS: Record<string, Allergen> = {
  nut: "tree_nut", nuts: "tree_nut", treenut: "tree_nut", treenuts: "tree_nut", tree_nut: "tree_nut", tree_nuts: "tree_nut",
  peanut: "peanut", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  gluten: "gluten", wheat: "gluten",
  soy: "soy", soya: "soy", soybean: "soy", soybeans: "soy",
  dairy: "dairy", milk: "dairy",
  egg: "egg", eggs: "egg",
  shellfish: "shellfish", shellfishes: "shellfish", shrimp: "shellfish", prawn: "shellfish", prawns: "shellfish",
};

/** Normalizes user-provided allergen text ("Tree Nuts", "peanuts") to canonical values; null if unknown. */
export function normalizeAllergen(input: string): Allergen | null {
  const key = input.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return SYNONYMS[key] ?? SYNONYMS[key.replace(/_/g, "")] ?? null;
}
