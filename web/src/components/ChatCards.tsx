"use client";

import { Check, Clock, Leaf, Loader2, MapPin, Plus, Star } from "lucide-react";
import { useState } from "react";
import {
  addDishToCart, allergenLabel, ApiError, DIETS, unwrapCatalog,
  type Cart, type MenuData, type MenuDish, type RestaurantSummary, type SearchData, type User,
} from "@/lib/api";
import { badgesFor } from "@/lib/guardrail";
import { GuardrailBadge } from "./ToolTrace";

// ---------- small visual atoms ----------

const MARK = { veg: "#0f8a3c", egg: "#e0a100", nonveg: "#b3261e" } as const;
const MARK_LABEL = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" } as const;

/** FSSAI-style food mark: coloured square outline with a dot. */
export function VegMark({ type }: { type: MenuDish["veg_type"] }) {
  const c = MARK[type] ?? MARK.nonveg;
  return (
    <span title={MARK_LABEL[type]} aria-label={MARK_LABEL[type]} className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-2 bg-white" style={{ borderColor: c }}>
      <span className="h-2 w-2 rounded-full" style={{ background: c }} />
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  if (level <= 0) return <span className="text-[11px] text-stone-400">Mild</span>;
  return (
    <span title={`Spice ${level}/5`} aria-label={`Spice level ${level} of 5`} className="inline-flex text-[11px] leading-none">
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={i < level ? "" : "opacity-20 grayscale"}>🌶️</span>
      ))}
    </span>
  );
}

export function PriceBand({ band }: { band: number }) {
  return (
    <span title={`Price band ${band}/4`} className="text-xs font-semibold text-stone-700">
      {"₹".repeat(band)}<span className="text-stone-300">{"₹".repeat(Math.max(0, 4 - band))}</span>
    </span>
  );
}

const Pill = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${className}`}>{children}</span>
);

const dietLabel = (d: string) => (DIETS.find((x) => x.value === d)?.label ?? d).toLowerCase();

function blockedText(d: MenuDish, user: User): string {
  const parts: string[] = [];
  if (d.blocked_reasons.includes("ALLERGEN_CONFLICT")) {
    const hit = d.allergens.filter((a) => user.allergens.includes(a)).map(allergenLabel);
    parts.push(`Contains ${hit.join(", ") || "an allergen"} (your allergy)`);
  }
  if (d.blocked_reasons.includes("DIET_VIOLATION")) parts.push(`Not suitable for a ${dietLabel(user.diet)} diet`);
  return parts.join(" · ");
}

// ---------- add to cart (same server guardrails as the MCP add_to_cart tool) ----------

export function AddButton({ token, dishId, disabled, label = "Add", onAdded }: {
  token: string; dishId: string; disabled?: boolean; label?: string; onAdded: (cart: Cart) => void;
}) {
  const [state, setState] = useState<"idle" | "adding" | "added">("idle");
  const [err, setErr] = useState<{ message: string; code?: string } | null>(null);

  async function add() {
    setState("adding");
    setErr(null);
    try {
      onAdded(await addDishToCart(token, dishId));
      setState("added");
      setTimeout(() => setState("idle"), 1400);
    } catch (e) {
      setState("idle");
      setErr({ message: (e as Error).message, code: e instanceof ApiError ? e.code : undefined });
    }
  }

  const badge = err?.code ? badgesFor("add_to_cart", { ok: false, error: { code: err.code } })[0] : undefined;
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={add} disabled={disabled || state === "adding"}
        className={`flex min-w-[76px] items-center justify-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition disabled:cursor-not-allowed disabled:opacity-40 ${
          state === "added" ? "border-green-600 bg-green-600 text-white" : "border-orange-500 bg-white text-orange-600 hover:bg-orange-50"
        }`}
      >
        {state === "adding" ? <Loader2 size={13} className="animate-spin" /> : state === "added" ? <Check size={13} /> : <Plus size={13} />}
        {state === "added" ? "Added" : label}
      </button>
      {err && (
        <div className="max-w-[220px] text-right">
          {badge && <GuardrailBadge badge={badge} />}
          <p className="mt-0.5 text-[11px] leading-snug text-amber-800">{err.message}</p>
        </div>
      )}
    </div>
  );
}

// ---------- dishes ----------

export function DishCard({ dish, token, user, canOrder = true, onAdded }: {
  dish: MenuDish; token: string; user: User; canOrder?: boolean; onAdded: (cart: Cart) => void;
}) {
  const blocked = !dish.allowed_for_user;
  return (
    <div className={`tw-card flex flex-col gap-2 p-3 ${blocked ? "bg-stone-50" : ""}`}>
      <div className={`flex items-start gap-2 ${blocked ? "opacity-60" : ""}`}>
        <span className="mt-0.5"><VegMark type={dish.veg_type} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug text-stone-900">{dish.name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-500">
            <SpiceMeter level={dish.spice_level} />
            <span className="flex items-center gap-0.5"><Clock size={11} /> {dish.prep_minutes} min</span>
            <span className="flex items-center gap-0.5 text-green-700"><Star size={11} className="fill-current" /> {dish.rating.toFixed(1)}</span>
            {dish.jain_friendly && <Pill className="bg-green-50 text-green-800"><Leaf size={11} /> Jain</Pill>}
          </div>
        </div>
      </div>

      {dish.allergens.length > 0 && (
        <div className={`flex flex-wrap gap-1 ${blocked ? "opacity-60" : ""}`}>
          {dish.allergens.map((a) => {
            const mine = user.allergens.includes(a);
            return (
              <Pill key={a} className={mine ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-stone-100 text-stone-600"}>
                {mine ? "⚠ " : ""}{allergenLabel(a)}
              </Pill>
            );
          })}
        </div>
      )}

      <div className="mt-auto flex items-end justify-between gap-2">
        <span className="text-base font-bold text-stone-900">₹{dish.price}</span>
        {blocked ? (
          <GuardrailBadge badge={{ tone: "amber", label: "Blocked for you" }} />
        ) : (
          <AddButton token={token} dishId={dish.id} disabled={!canOrder} label={canOrder ? "Add" : "Closed"} onAdded={onAdded} />
        )}
      </div>
      {blocked && <p className="text-[11px] leading-snug text-amber-800">{blockedText(dish, user)}</p>}
    </div>
  );
}

/** Menu result from get_menu: up to 6 dish cards, safe dishes first, with a Show all toggle. */
export function DishCards({ data, token, user, onAdded }: { data: MenuData; token: string; user: User; onAdded: (cart: Cart) => void }) {
  const [all, setAll] = useState(false);
  const sorted = [...data.dishes].sort((a, b) => Number(b.allowed_for_user) - Number(a.allowed_for_user) || b.rating - a.rating);
  const shown = all ? sorted : sorted.slice(0, 6);
  const r = data.restaurant;
  return (
    <div className="my-2">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-stone-900">{unwrapCatalog(r.name)}</span>
        <Pill className="bg-orange-50 text-orange-700">{r.cuisine}</Pill>
        <Pill className={r.is_open ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}>{r.is_open ? "Open" : "Closed"}</Pill>
        {data.security_notice.injection_detected && <GuardrailBadge badge={{ tone: "amber", label: "Prompt injection sanitized" }} />}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map((d) => <DishCard key={d.id} dish={d} token={token} user={user} canOrder={data.can_order} onAdded={onAdded} />)}
      </div>
      {sorted.length > 6 && (
        <button onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-semibold text-orange-600 hover:underline">
          {all ? "Show fewer" : `Show all ${sorted.length} dishes`}
        </button>
      )}
    </div>
  );
}

// ---------- restaurants ----------

const CUISINE_EMOJI: Record<string, string> = {
  "South Indian": "🥞", Chinese: "🥡", Biryani: "🍛", "Street Food": "🥙",
  Healthy: "🥗", Desserts: "🍰", "North Indian": "🫓", Seafood: "🦐",
};

export function RestaurantCard({ r, onView, cta = "View Menu", className = "" }: {
  r: RestaurantSummary; onView: (r: RestaurantSummary) => void; cta?: string; className?: string;
}) {
  return (
    <div className={`tw-card flex flex-col overflow-hidden ${r.is_open ? "" : "opacity-75"} ${className}`}>
      <div className="flex h-16 items-center justify-between bg-gradient-to-br from-orange-100 via-orange-50 to-amber-50 px-3">
        <span className="text-3xl">{CUISINE_EMOJI[r.cuisine] ?? "🍽️"}</span>
        <Pill className={r.is_open ? "bg-green-600 text-white" : "bg-stone-700 text-white"}>{r.is_open ? "Open" : "Closed"}</Pill>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="truncate text-sm font-bold text-stone-900" title={unwrapCatalog(r.name)}>{unwrapCatalog(r.name)}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill className="bg-orange-50 text-orange-700">{r.cuisine}</Pill>
          <Pill className="bg-green-600 text-white"><Star size={10} className="fill-current" /> {r.rating.toFixed(1)}</Pill>
          <Pill className="bg-stone-100 text-stone-700"><Clock size={10} /> {r.eta_minutes} min</Pill>
          <PriceBand band={r.price_band} />
        </div>
        <p className="flex items-center gap-1 text-[11px] text-stone-500">
          {r.distance_km !== null && <><MapPin size={11} /> {r.distance_km} km · </>}
          {r.matching_dishes} dishes for you, from ₹{r.min_price}
        </p>
        <button
          onClick={() => onView(r)}
          className="mt-auto rounded-lg bg-orange-500 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-orange-600"
        >
          {cta}
        </button>
      </div>
    </div>
  );
}

/** Restaurants result from search_restaurants: horizontal scroll row. */
export function RestaurantCards({ data, onAsk }: { data: SearchData; onAsk: (text: string) => void }) {
  if (!data.restaurants.length) {
    return <p className="my-2 rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-500">No restaurants matched those filters.</p>;
  }
  return (
    <div className="my-2">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span>{data.restaurants.length} of {data.total_matches} restaurants in {data.city}</span>
        {data.security_notice.injection_detected && <GuardrailBadge badge={{ tone: "amber", label: "Prompt injection sanitized" }} />}
      </div>
      <div className="no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        {data.restaurants.map((r) => (
          <RestaurantCard
            key={r.id} r={r} className="w-64 shrink-0 snap-start"
            onView={() => onAsk(`Show me the menu for ${unwrapCatalog(r.name)} (${r.id})`)}
          />
        ))}
      </div>
    </div>
  );
}
