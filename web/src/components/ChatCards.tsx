"use client";

import { Clock, Leaf, Loader2, Lock, MapPin, Minus, Plus, Star } from "lucide-react";
import { useState } from "react";
import {
  addDishToCart, allergenLabel, api, ApiError, DIETS, unwrapCatalog,
  type Cart, type MenuData, type MenuDish, type RestaurantSummary, type SearchData, type User,
} from "@/lib/api";
import { qtyIn, useCartCtx } from "@/lib/cartContext";
import { dishCuisine, dishPhoto, foodPhoto } from "@/lib/foodVisuals";
import { badgesFor } from "@/lib/guardrail";
import { FoodImage } from "./FoodImage";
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
    <span title={`Price band ${band}/4`} className="text-xs font-bold text-stone-700">
      {"₹".repeat(band)}<span className="text-stone-300">{"₹".repeat(Math.max(0, 4 - band))}</span>
    </span>
  );
}

export const Pill = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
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
  return `Blocked: ${parts.join(" · ")}`;
}

// ---------- ADD button / quantity stepper (same server guardrails as the MCP add_to_cart tool) ----------

/** White/orange ADD that becomes a `- 1 +` stepper once the dish is in the shared cart. */
export function AddControl({ dishId, disabled, label = "ADD", onAdded, onError }: {
  dishId: string; disabled?: boolean; label?: string;
  onAdded?: (cart: Cart) => void; onError?: (e: { message: string; code?: string } | null) => void;
}) {
  const { token, cart, setCart } = useCartCtx();
  const qty = qtyIn(cart, dishId);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<Cart>) {
    setBusy(true);
    onError?.(null);
    try {
      const next = await fn();
      setCart(next);
      onAdded?.(next);
    } catch (e) {
      onError?.({ message: (e as Error).message, code: e instanceof ApiError ? e.code : undefined });
    } finally {
      setBusy(false);
    }
  }
  const add = () => run(() => addDishToCart(token, dishId, 1));
  const less = () => run(() => api<Cart>(`/api/cart/items/${dishId}`, { token, method: "PATCH", body: { quantity: qty - 1 } }));

  const base = "flex h-9 w-24 items-center justify-center rounded-lg border bg-white text-sm font-extrabold shadow-md transition";
  if (qty === 0) {
    return (
      <button onClick={add} disabled={disabled || busy} className={`${base} border-stone-200 uppercase tracking-wide text-orange-600 hover:border-orange-400 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50`}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : label}
        {!busy && label === "ADD" && <Plus size={11} className="ml-0.5 -mt-2 opacity-70" />}
      </button>
    );
  }
  return (
    <div className={`${base} justify-between border-orange-300 px-1 text-orange-600`}>
      <button onClick={less} disabled={busy} className="rounded p-1.5 hover:bg-orange-50" aria-label="Remove one"><Minus size={14} /></button>
      {busy ? <Loader2 size={14} className="animate-spin" /> : <span className="tabular-nums">{qty}</span>}
      <button onClick={add} disabled={busy} className="rounded p-1.5 hover:bg-orange-50" aria-label="Add one more"><Plus size={14} /></button>
    </div>
  );
}

// ---------- dishes ----------

export function DishCard({ dish, user, cuisine, canOrder = true, onAdded }: {
  dish: MenuDish; user: User; cuisine?: string | null; canOrder?: boolean; onAdded?: (cart: Cart) => void;
}) {
  const [err, setErr] = useState<{ message: string; code?: string } | null>(null);
  const blocked = !dish.allowed_for_user;
  const badge = err?.code ? badgesFor("add_to_cart", { ok: false, error: { code: err.code } })[0] : undefined;

  return (
    <div className={`tw-card p-3 ${blocked ? "bg-stone-50" : ""}`}>
      <div className="flex gap-3">
        <div className={`min-w-0 flex-1 ${blocked ? "opacity-60" : ""}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <VegMark type={dish.veg_type} />
            {dish.jain_friendly && <Pill className="bg-green-50 text-green-800"><Leaf size={11} /> Jain</Pill>}
            {dish.rating >= 4.5 && <span className="text-[10px] font-bold uppercase tracking-wide text-orange-600">Bestseller</span>}
          </div>
          <p className="mt-1.5 text-[15px] font-semibold leading-snug text-stone-900">{dish.name}</p>
          <p className="mt-0.5 text-sm font-semibold text-stone-800">₹{dish.price}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-stone-500">
            <span className="flex items-center gap-0.5 font-semibold text-green-700"><Star size={11} className="fill-current" /> {dish.rating.toFixed(1)}</span>
            <span className="flex items-center gap-0.5"><Clock size={11} /> {dish.prep_minutes} min</span>
            <SpiceMeter level={dish.spice_level} />
          </div>
          {dish.allergens.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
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
        </div>

        <div className="relative w-28 shrink-0 self-start pb-4 sm:w-32">
          <FoodImage src={dishPhoto(dish.name, dish.id, cuisine, 320)} cuisine={dishCuisine(dish.name, cuisine)} alt={dish.name} className={`aspect-square w-full rounded-2xl shadow-sm ${blocked ? "grayscale" : ""}`}>
            {blocked && <div className="absolute inset-0 grid place-items-center bg-black/45 text-white"><Lock size={22} /></div>}
          </FoodImage>
          {!blocked && (
            <div className="absolute inset-x-0 bottom-0 flex justify-center">
              <AddControl dishId={dish.id} disabled={!canOrder} label={canOrder ? "ADD" : "CLOSED"} onAdded={onAdded} onError={setErr} />
            </div>
          )}
        </div>
      </div>

      {blocked && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs leading-snug text-amber-900 ring-1 ring-amber-200">
          <Lock size={13} className="mt-0.5 shrink-0" />
          <span>{blockedText(dish, user)} <span className="font-mono text-[10px] text-amber-700/80">[{dish.blocked_reasons.join(", ")}]</span></span>
        </div>
      )}
      {err && (
        <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 ring-1 ring-amber-200">
          {badge && <GuardrailBadge badge={badge} />} <span className="block pt-0.5">{err.message}</span>
        </div>
      )}
    </div>
  );
}

/** Menu result from get_menu: up to 6 dish cards, safe dishes first, with a Show all toggle. */
export function DishCards({ data, user, onAdded }: { data: MenuData; user: User; onAdded?: (cart: Cart) => void }) {
  const [all, setAll] = useState(false);
  const sorted = [...data.dishes].sort((a, b) => Number(b.allowed_for_user) - Number(a.allowed_for_user) || b.rating - a.rating);
  const shown = all ? sorted : sorted.slice(0, 6);
  const r = data.restaurant;
  return (
    <div className="my-2">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-bold text-stone-900">{unwrapCatalog(r.name)}</span>
        <Pill className="bg-orange-50 text-orange-700">{r.cuisine}</Pill>
        <Pill className={r.is_open ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}>{r.is_open ? "Open" : "Closed"}</Pill>
        {data.security_notice.injection_detected && <GuardrailBadge badge={{ tone: "amber", label: "Prompt injection sanitized" }} />}
      </div>
      <div className="grid gap-2.5 xl:grid-cols-2">
        {shown.map((d) => <DishCard key={d.id} dish={d} user={user} cuisine={r.cuisine} canOrder={data.can_order} onAdded={onAdded} />)}
      </div>
      {sorted.length > 6 && (
        <button onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-bold text-orange-600 hover:underline">
          {all ? "Show fewer" : `Show all ${sorted.length} dishes`}
        </button>
      )}
    </div>
  );
}

// ---------- restaurants ----------

export function RestaurantCard({ r, onView, className = "", sanitized = false }: {
  r: RestaurantSummary; onView: (r: RestaurantSummary) => void; className?: string; sanitized?: boolean;
}) {
  const name = unwrapCatalog(r.name);
  return (
    <button
      onClick={() => onView(r)}
      className={`tw-card group overflow-hidden text-left transition duration-300 hover:-translate-y-1 hover:shadow-[0_14px_34px_rgba(28,28,28,0.16)] focus-visible:ring-2 focus-visible:ring-orange-400 ${className}`}
    >
      <FoodImage src={foodPhoto(r.cuisine, r.id, 640)} cuisine={r.cuisine} alt={name} emojiClass="text-6xl" className={`aspect-[16/10] w-full ${r.is_open ? "" : "grayscale"}`}>
        <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
        <span className="absolute left-0 top-3 rounded-r-md bg-orange-500 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white shadow-md">From ₹{r.min_price}</span>
        {sanitized && <span className="absolute right-2 top-2 rounded-full bg-amber-100/95 px-2 py-0.5 text-[10px] font-bold text-amber-900 shadow">🛡️ Sanitized</span>}
        <div className="absolute inset-x-3 bottom-2.5 text-white">
          <p className="truncate text-lg font-extrabold leading-tight drop-shadow" title={name}>{name}</p>
          <p className="truncate text-xs text-white/85">{r.cuisine} · {r.matching_dishes} dishes for you</p>
        </div>
        {!r.is_open && (
          <div className="absolute inset-0 grid place-items-center bg-stone-900/55">
            <span className="rounded-md border border-white/70 px-3 py-1 text-sm font-extrabold uppercase tracking-widest text-white">Closed</span>
          </div>
        )}
      </FoodImage>
      <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-stone-600">
        <span className="flex items-center gap-0.5 rounded-md bg-green-600 px-1.5 py-0.5 text-[11px] font-bold text-white"><Star size={10} className="fill-current" /> {r.rating.toFixed(1)}</span>
        <span className="flex items-center gap-1 font-semibold text-stone-800"><Clock size={12} /> {r.eta_minutes} mins</span>
        <span className="text-stone-300">•</span>
        <PriceBand band={r.price_band} />
        {r.distance_km !== null && <span className="ml-auto flex items-center gap-0.5 text-stone-500"><MapPin size={11} /> {r.distance_km} km</span>}
      </div>
    </button>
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
        {data.security_notice.injection_detected && <GuardrailBadge badge={{ tone: "amber", label: "Sanitized: prompt injection removed" }} />}
      </div>
      <div className="no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3 pt-1">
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
