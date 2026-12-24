import type { Diet } from "./db.js";
import { fail, type ServiceError } from "./types.js";

export interface DishFacts {
  id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
}

/** jain ⊂ veg ⊂ eggetarian ⊂ nonveg */
export function dietAllows(diet: Diet, d: Pick<DishFacts, "veg_type" | "jain_friendly">): boolean {
  switch (diet) {
    case "jain": return d.veg_type === "veg" && d.jain_friendly === true;
    case "veg": return d.veg_type === "veg";
    case "eggetarian": return d.veg_type !== "nonveg";
    case "nonveg": return true;
  }
}

export const allergenConflicts = (userAllergens: string[], dishAllergens: string[]) =>
  dishAllergens.filter((a) => userAllergens.includes(a));

/** SQL predicate (on alias `d`) equivalent to dietAllows, kept next to it so they cannot drift. */
export const dietSql = (diet: Diet): string =>
  ({
    jain: "(d.veg_type = 'veg' AND d.jain_friendly)",
    veg: "d.veg_type = 'veg'",
    eggetarian: "d.veg_type <> 'nonveg'",
    nonveg: "TRUE",
  })[diet];

/** The single code-level gate for adding/keeping a dish in a cart. Returns the first violation or null. */
export function checkDish(
  user: { diet: Diet; allergens: string[] },
  dish: DishFacts,
  restaurant: { id: string; name: string; is_open: boolean },
): ServiceError | null {
  if (!restaurant.is_open) {
    return fail("RESTAURANT_CLOSED", `${restaurant.name} is currently closed.`, { restaurant_id: restaurant.id }).error;
  }
  if (!dietAllows(user.diet, dish)) {
    return fail("DIET_VIOLATION", `"${dish.name}" is not allowed for a ${user.diet} diet.`, {
      dish_id: dish.id, diet: user.diet, veg_type: dish.veg_type, jain_friendly: dish.jain_friendly,
    }).error;
  }
  const hits = allergenConflicts(user.allergens, dish.allergens);
  if (hits.length) {
    return fail("ALLERGEN_CONFLICT", `"${dish.name}" contains ${hits.join(", ")}, which the user is allergic to.`, {
      dish_id: dish.id, conflicting_allergens: hits,
    }).error;
  }
  return null;
}