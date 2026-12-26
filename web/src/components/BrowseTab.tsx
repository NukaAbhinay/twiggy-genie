"use client";

import { Loader2, MessageCircle, Search, ShoppingBag, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, CITIES, unwrapCatalog, type MenuData, type RestaurantSummary, type SearchData, type User } from "@/lib/api";
import { CUISINE_NAMES, foodPhoto } from "@/lib/foodVisuals";
import { useGenieContext } from "@/lib/useGenieContext";
import { DishCard, RestaurantCard } from "./ChatCards";
import { findCustomAllergenConflict, useCustomAllergens } from "@/lib/customAllergens";
import { FoodImage } from "./FoodImage";
import { HeroBanner } from "./HeroBanner";
import { GuardrailBadge } from "./ToolTrace";

const control = "rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={`rounded-full border px-3.5 py-2 text-sm transition ${on ? "border-orange-400 bg-orange-50 font-bold text-orange-700" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"}`}
    >
      {children}
    </button>
  );
}

/** Slide-over menu for one restaurant: photo header, Swiggy-style dish cards with ADD / stepper. */
function MenuSheet({ id, token, user, onClose, onCart, onAsk, onGroup, onOpenCart, cartCount = 0 }: {
  onGroup?: (restaurantId: string) => void;
  onOpenCart?: () => void;
  cartCount?: number;
  id: string; token: string; user: User; onClose: () => void; onCart: () => void; onAsk: (text: string) => void;
}) {
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const customAllergens = useCustomAllergens();
  const [onlyMine, setOnlyMine] = useState(false);

  useEffect(() => {
    let alive = true;
    setMenu(null);
    setError(null);
    api<MenuData>(`/api/restaurants/${id}/menu`, { token }).then((m) => alive && setMenu(m)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [id, token]);

  const dishes = (menu?.dishes ?? [])
    .filter((d) => !onlyMine || d.allowed_for_user)
    .sort((a, b) => Number(b.allowed_for_user) - Number(a.allowed_for_user) || b.rating - a.rating);
  const name = menu ? unwrapCatalog(menu.restaurant.name) : "Menu";
  const cuisine = menu?.restaurant.cuisine;

  return (
    <>
      <div className="tw-fade-in fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="tw-slide-right fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-stone-50 shadow-2xl">
        <FoodImage src={foodPhoto(cuisine, id, 800)} cuisine={cuisine} className="h-40 shrink-0" emojiClass="text-7xl">
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
          {onGroup && (
            <button onClick={() => onGroup(id)} className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur hover:bg-black/65">
              <Users size={13} /> Group order
            </button>
          )}
          <button onClick={onClose} className="absolute right-3 top-3 rounded-full bg-black/45 p-1.5 text-white backdrop-blur hover:bg-black/65" aria-label="Close menu"><X size={18} /></button>
          <div className="absolute inset-x-4 bottom-3 text-white">
            <h2 className="truncate text-2xl font-extrabold drop-shadow">{name}</h2>
            {menu && (
              <p className="mt-0.5 text-xs text-white/85">
                {menu.restaurant.cuisine} {"\u00B7"} <span className="rounded bg-green-600 px-1 font-bold">{"\u2605"} {menu.restaurant.rating.toFixed(1)}</span> {"\u00B7"} {menu.restaurant.open_hours} {"\u00B7"} {menu.restaurant.is_open ? "Open now" : "Closed"}
              </p>
            )}
          </div>
        </FoodImage>

        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2.5">
          <Toggle on={onlyMine} onChange={setOnlyMine}>Only dishes I can have</Toggle>
          <span className="flex items-center gap-2 text-xs text-stone-500">
            {menu?.security_notice.injection_detected && <GuardrailBadge badge={{ tone: "amber", label: "Prompt injection sanitized" }} />}
            {menu && `${dishes.length} of ${menu.dishes.length}`}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {!menu && !error && <div className="flex justify-center py-10 text-stone-400"><Loader2 className="animate-spin" /></div>}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {menu && !menu.can_order && (
            <p className="rounded-lg bg-stone-200 px-3 py-2 text-sm font-medium text-stone-700">This restaurant is closed, so items cannot be added right now.</p>
          )}
          {menu && dishes.map((d) => {
            const customHit = findCustomAllergenConflict(d.name, (d as { description?: string }).description, customAllergens);
            return (
              <div key={d.id} className="space-y-1">
                {customHit && (
                  <p className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 ring-1 ring-red-200">
                    {"\u{1F6E1}\uFE0F"} Blocked: contains your custom allergen &ldquo;{customHit}&rdquo;
                  </p>
                )}
                <DishCard dish={d} user={user} cuisine={cuisine} canOrder={menu.can_order && !customHit} onAdded={onCart} />
              </div>
            );
          })}
        </div>

        {menu && (
          <div className={`grid gap-2 border-t border-stone-200 bg-white p-3 ${cartCount > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
            <button
              onClick={() => onAsk(`Tell me about ${name} (${menu.restaurant.id}) and recommend what I should order from its menu.`)}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FC8019] px-3 py-3 text-xs font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600"
            >
              <MessageCircle size={15} /> {cartCount > 0 ? "Ask Genie" : "Ask Genie about this restaurant"}
            </button>
            {cartCount > 0 && (
              <button
                onClick={() => { onClose(); onOpenCart?.(); }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-3 py-3 text-xs font-extrabold uppercase tracking-wide text-white shadow-lg hover:bg-stone-800"
              >
                <ShoppingBag size={15} /> Go to Cart ({cartCount})
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}

export function BrowseTab({ token, user, onCart, onAskGenie, onCombo, onGroup, onOpenCart, cartCount = 0, onCityChange }: {
  token: string;
  user: User;
  onCart: () => void;
  onAskGenie: (text: string) => void;
  onCombo?: () => void;
  onGroup?: (restaurantId: string) => void;
  onOpenCart?: () => void;
  cartCount?: number;
  onCityChange?: (city: string) => void;
}) {
  const ctx = useGenieContext(user);
  const [city, setCity] = useState<string>(user.city ?? CITIES[0]);
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(true);
  const [data, setData] = useState<SearchData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const customAllergens = useCustomAllergens();
  const [selected, setSelected] = useState<string | null>(null);

  const allergensKey = user.allergens.join(",");
  useEffect(() => { if (user.city) setCity(user.city); }, [user.city]);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      const q = new URLSearchParams({ city, open_only: String(openOnly), limit: "25" });
      if (cuisine) q.set("cuisine", cuisine);
      if (query.trim()) q.set("query", query.trim());
      if (vegOnly) q.set("diet", "veg");
      try {
        const res = await api<SearchData>(`/api/restaurants?${q}`, { token });
        if (!ctrl.signal.aborted) { setData(res); setError(null); }
      } catch (e) {
        if (!ctrl.signal.aborted) setError((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [token, city, cuisine, query, vegOnly, openOnly, user.diet, allergensKey]);

  const view = (r: RestaurantSummary) => setSelected(r.id);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <HeroBanner user={user} ctx={ctx} onAsk={onAskGenie} onCombo={onCombo} />

        <section>
          <h2 className="mb-3 text-lg font-extrabold text-stone-900">What{"\u2019"}s on your mind?</h2>
          <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {[{ name: "", label: "All" }, ...CUISINE_NAMES.map((c) => ({ name: c, label: c }))].map((c) => {
              const active = cuisine === c.name;
              return (
                <button key={c.label} onClick={() => setCuisine(c.name)} className="group flex w-20 shrink-0 flex-col items-center gap-2" aria-pressed={active}>
                  <FoodImage
                    src={foodPhoto(c.name || "Biryani", `strip-${c.label}`, 240)} cuisine={c.name || "Biryani"} emojiClass="text-3xl"
                    className={`h-[72px] w-[72px] rounded-full shadow-md ring-offset-2 transition duration-300 group-hover:scale-105 ${active ? "ring-[3px] ring-orange-500" : "ring-0"}`}
                  >
                    {!c.name && <div className="absolute inset-0 grid place-items-center bg-orange-500/80 text-sm font-extrabold text-white">ALL</div>}
                  </FoodImage>
                  <span className={`text-center text-xs leading-tight ${active ? "font-extrabold text-orange-600" : "font-semibold text-stone-700"}`}>{c.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search restaurants or dishes (biryani, dosa, paneer)" className={`${control} w-full pl-9`} />
            </div>
            <select
              className={control}
              value={city}
              onChange={(e) => { const next = e.target.value; setCity(next); onCityChange?.(next); }}
              aria-label="City"
            >
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <Toggle on={vegOnly} onChange={setVegOnly}>Veg only</Toggle>
            <Toggle on={openOnly} onChange={setOpenOnly}>Open now</Toggle>
            {loading && <Loader2 size={16} className="animate-spin text-orange-500" />}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-stone-900">
              {cuisine || "All"} restaurants in {city}
              {data && <span className="ml-2 text-sm font-medium text-stone-400">{data.restaurants.length} of {data.total_matches}</span>}
            </h2>
            {data?.security_notice.injection_detected && <GuardrailBadge badge={{ tone: "amber", label: "Sanitized: prompt injection removed" }} />}
          </div>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {data && !data.restaurants.length && !loading && (
            <p className="tw-card px-4 py-10 text-center text-sm text-stone-500">No restaurants match these filters. Try another cuisine or switch off Veg only.</p>
          )}
          {data && data.restaurants.length > 0 && (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.restaurants.map((r) => <RestaurantCard key={r.id} r={r} onView={view} />)}
            </div>
          )}
        </section>
      </div>

      {selected && (
        <MenuSheet
          id={selected}
          token={token}
          user={user}
          onGroup={onGroup}
          onCart={onCart}
          onOpenCart={onOpenCart}
          cartCount={cartCount}
          onClose={() => setSelected(null)}
          onAsk={(text) => { setSelected(null); onAskGenie(text); }}
        />
      )}
    </div>
  );
}