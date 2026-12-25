/**
 * Forgiving input normalization for the graded contract: common city and diet spellings map to the
 * canonical values. Unknown input is passed through so validation still rejects it.
 */
const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

const CITIES: Record<string, string> = {
  bengaluru: "Bengaluru", bangalore: "Bengaluru",
  mumbai: "Mumbai", bombay: "Mumbai",
  delhi: "Delhi", newdelhi: "Delhi", ncr: "Delhi", delhincr: "Delhi", newdelhincr: "Delhi",
  hyderabad: "Hyderabad", hyd: "Hyderabad",
  pune: "Pune", poona: "Pune",
  chennai: "Chennai", madras: "Chennai",
};

const DIETS: Record<string, string> = {
  veg: "veg", vegetarian: "veg", pureveg: "veg", purevegetarian: "veg",
  nonveg: "nonveg", nonvegetarian: "nonveg",
  eggetarian: "eggetarian", egg: "eggetarian", eggs: "eggetarian", ovo: "eggetarian", ovoveg: "eggetarian", ovovegetarian: "eggetarian", eggovoveg: "eggetarian",
  jain: "jain", jainveg: "jain", jainvegetarian: "jain",
};

/** "Bangalore" -> "Bengaluru", "bombay" -> "Mumbai", "New Delhi/NCR" -> "Delhi". Unknown cities are returned trimmed. */
export const normalizeCity = (input: string): string => CITIES[letters(input)] ?? input.trim();

/** "Vegetarian" -> "veg", "non-veg" / "non_veg" -> "nonveg", "ovo-veg" -> "eggetarian". Null if unrecognized. */
export const normalizeDiet = (input: string): string | null => DIETS[letters(input)] ?? null;