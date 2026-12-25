/**
 * Time-of-day + live weather context for Genie (bonus feature). Pure helpers plus one fetch to the
 * free, keyless Open-Meteo API. Never throws: if the weather call fails, only the time slot is used.
 */

export type MealSlot = "Breakfast" | "Lunch" | "Evening Chai & Snacks" | "Dinner" | "Late Night";

export interface SuggestionChip { emoji: string; label: string; prompt: string }

export interface GenieContext {
  city: string;
  day: string;
  time_label: string; // e.g. "7:42 PM"
  slot: MealSlot;
  weather: {
    temp_c: number | null;
    condition: string;
    emoji: string;
    kind: "clear" | "cloudy" | "fog" | "rain" | "storm" | "snow" | "unknown";
    source: "live" | "unavailable";
  };
  suggestions: SuggestionChip[];
}

const CITY_COORDS: Record<string, [number, number]> = {
  bengaluru: [12.9716, 77.5946], mumbai: [19.076, 72.8777], delhi: [28.6139, 77.209],
  hyderabad: [17.385, 78.4867], pune: [18.5204, 73.8567], chennai: [13.0827, 80.2707],
};

export function istParts(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", hour: "numeric", minute: "2-digit", hour12: false })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  const hour = Number(p.hour) % 24;
  const minute = Number(p.minute);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return { hour, day: p.weekday as string, time_label: `${h12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}` };
}

/** IST meal slot: 05-11 Breakfast, 11-16 Lunch, 16-19 Evening Chai & Snacks, 19-23 Dinner, 23-05 Late Night. */
export function mealSlot(hour: number): MealSlot {
  if (hour >= 5 && hour < 11) return "Breakfast";
  if (hour >= 11 && hour < 16) return "Lunch";
  if (hour >= 16 && hour < 19) return "Evening Chai & Snacks";
  if (hour >= 19 && hour < 23) return "Dinner";
  return "Late Night";
}

/** WMO weather interpretation codes used by Open-Meteo. */
export function describeWeather(code: number | null): Pick<GenieContext["weather"], "condition" | "emoji" | "kind"> {
  if (code === null) return { condition: "weather unavailable", emoji: "🌡️", kind: "unknown" };
  if (code === 0) return { condition: "clear sky", emoji: "☀️", kind: "clear" };
  if (code <= 2) return { condition: code === 1 ? "mainly clear" : "partly cloudy", emoji: "🌤️", kind: "clear" };
  if (code === 3) return { condition: "overcast", emoji: "☁️", kind: "cloudy" };
  if (code === 45 || code === 48) return { condition: "foggy", emoji: "🌫️", kind: "fog" };
  if (code >= 51 && code <= 57) return { condition: "drizzle", emoji: "🌦️", kind: "rain" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: code >= 80 ? "rain showers" : code >= 65 ? "heavy rain" : "rain", emoji: "🌧️", kind: "rain" };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { condition: "snow", emoji: "❄️", kind: "snow" };
  if (code >= 95) return { condition: "thunderstorm", emoji: "⛈️", kind: "storm" };
  return { condition: "cloudy", emoji: "☁️", kind: "cloudy" };
}

/** Three contextual prompt chips. Genie still applies the user's diet, allergens and budget. */
export function suggestionsFor(slot: MealSlot, kind: GenieContext["weather"]["kind"], tempC: number | null): SuggestionChip[] {
  const wet = kind === "rain" || kind === "storm";
  const hot = tempC !== null && tempC >= 33;
  const cool = tempC !== null && tempC <= 21;
  const ask = (when: string, what: string) => `${when}. ${what} Only suggest open restaurants near me that fit my diet and allergens.`;
  switch (slot) {
    case "Breakfast":
      return [
        { emoji: "🥞", label: wet || cool ? "Hot South Indian breakfast" : "Dosa & idli", prompt: ask("It's breakfast time", "Suggest a South Indian breakfast like dosa or idli.") },
        { emoji: "🥗", label: "Light & healthy start", prompt: ask("It's breakfast time", "Suggest something light and healthy.") },
        { emoji: "⚡", label: "Quick bite", prompt: ask("It's breakfast time and I'm in a hurry", "Suggest something that arrives fast.") },
      ];
    case "Lunch":
      return hot
        ? [
            { emoji: "🥗", label: "Cool & light lunch", prompt: ask("It's a hot afternoon", "Suggest a light, cooling lunch.") },
            { emoji: "🍨", label: "Something chilled", prompt: ask("It's a hot afternoon", "Suggest a chilled dessert.") },
            { emoji: "🍛", label: "Biryani lunch", prompt: ask("It's lunch time", "Suggest a good biryani.") },
          ]
        : [
            { emoji: "🍛", label: "Biryani lunch", prompt: ask("It's lunch time", "Suggest a good biryani.") },
            { emoji: "🫓", label: "North Indian meal", prompt: ask("It's lunch time", "Suggest a filling North Indian meal.") },
            { emoji: "🥗", label: "Light & healthy", prompt: ask("It's lunch time", "Suggest something light and healthy.") },
          ];
    case "Evening Chai & Snacks":
      return wet
        ? [
            { emoji: "☕", label: "Hot chai-time snacks", prompt: ask("It's a rainy evening", "Suggest hot chai-time snacks like chaat or pakoda.") },
            { emoji: "🍲", label: "Steaming biryani", prompt: ask("It's a rainy evening", "Suggest a steaming hot biryani.") },
            { emoji: "🍜", label: "Hot Chinese", prompt: ask("It's a rainy evening", "Suggest hot soup or noodles.") },
          ]
        : [
            { emoji: "🥙", label: hot ? "Cool chaat" : "Street-food chaat", prompt: ask("It's evening snack time", "Suggest chaat or other street food.") },
            { emoji: "🍰", label: hot ? "Cold dessert" : "Something sweet", prompt: ask("It's evening snack time", "Suggest a dessert.") },
            { emoji: "🥞", label: "South Indian snacks", prompt: ask("It's evening snack time", "Suggest South Indian snacks.") },
          ];
    case "Dinner":
      return wet
        ? [
            { emoji: "🍲", label: "Comfort biryani", prompt: ask("It's a rainy dinner time", "Suggest a comforting biryani.") },
            { emoji: "🫓", label: "Curry & naan", prompt: ask("It's a rainy dinner time", "Suggest a warm North Indian curry with bread.") },
            { emoji: "🍜", label: "Hot Chinese", prompt: ask("It's a rainy dinner time", "Suggest hot Chinese food.") },
          ]
        : [
            { emoji: "🫓", label: "North Indian dinner", prompt: ask("It's dinner time", "Suggest a North Indian dinner.") },
            { emoji: "🍛", label: "Biryani night", prompt: ask("It's dinner time", "Suggest a good biryani.") },
            { emoji: "🥗", label: "Light dinner", prompt: ask("It's dinner time", "Suggest something light and healthy.") },
          ];
    default:
      return [
        { emoji: "🌙", label: "Light late-night bites", prompt: ask("It's late at night", "Suggest something light.") },
        { emoji: "🍛", label: "Midnight biryani", prompt: ask("It's late at night", "Suggest a biryani that is filling.") },
        { emoji: "🍰", label: "Sweet craving", prompt: ask("It's late at night", "Suggest a dessert.") },
      ];
  }
}

// ---- Open-Meteo (keyless). Cached 10 minutes per ~1 km cell; stale value is served if the API fails. ----
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; temp: number; code: number }>();

async function fetchWeather(lat: number, lng: number): Promise<{ temp: number; code: number } | null> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), next: { revalidate: 600 } } as RequestInit);
    if (!res.ok) throw new Error(`open-meteo ${res.status}`);
    const j = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
    const temp = j.current?.temperature_2m;
    const code = j.current?.weather_code;
    if (typeof temp !== "number" || typeof code !== "number") throw new Error("unexpected payload");
    cache.set(key, { at: Date.now(), temp, code });
    return { temp, code };
  } catch {
    return hit ? { temp: hit.temp, code: hit.code } : null; // stale beats nothing
  }
}

const validCoord = (lat: unknown, lng: unknown): lat is number =>
  typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng as number) <= 180;

export async function getGenieContext(input: { city?: string | null; lat?: number | null; lng?: number | null }): Promise<GenieContext> {
  const city = (input.city ?? "").trim().slice(0, 60);
  const t = istParts();
  const slot = mealSlot(t.hour);

  const known = CITY_COORDS[city.toLowerCase()];
  const coords: [number, number] | null =
    validCoord(input.lat, input.lng) ? [input.lat as number, input.lng as number] : known ?? null;
  const w = coords ? await fetchWeather(coords[0], coords[1]) : null;

  const d = describeWeather(w ? w.code : null);
  const temp = w ? Math.round(w.temp * 10) / 10 : null;
  return {
    city, day: t.day, time_label: t.time_label, slot,
    weather: { temp_c: temp, ...d, source: w ? "live" : "unavailable" },
    suggestions: suggestionsFor(slot, d.kind, temp),
  };
}
