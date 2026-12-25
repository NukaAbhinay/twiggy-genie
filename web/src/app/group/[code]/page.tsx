"use client";

import { Check, Copy, Flame, Loader2, Lock, Minus, Plus, ShieldAlert, Users } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Pill, SpiceMeter, VegMark } from "@/components/ChatCards";
import { FoodImage } from "@/components/FoodImage";
import { allergenLabel, api, ApiError, type GroupMenuDish, type GroupView } from "@/lib/api";
import { dishCuisine, dishPhoto, foodPhoto } from "@/lib/foodVisuals";

const NAME_KEY = "twiggy_guest_name";

function GuestDish({ dish, cuisine, qty, busy, disabled, onSet }: {
  dish: GroupMenuDish; cuisine: string; qty: number; busy: boolean; disabled: boolean; onSet: (q: number) => void;
}) {
  const blocked = !dish.allowed_for_host;
  return (
    <div className={`tw-card p-3 ${blocked ? "bg-stone-50" : ""}`}>
      <div className="flex gap-3">
        <div className={`min-w-0 flex-1 ${blocked ? "opacity-60" : ""}`}>
          <div className="flex items-center gap-1.5">
            <VegMark type={dish.veg_type as "veg" | "egg" | "nonveg"} />
            {dish.jain_friendly && <Pill className="bg-green-50 text-green-800">Jain</Pill>}
          </div>
          <p className="mt-1.5 text-[15px] font-semibold leading-snug text-stone-900">{dish.name}</p>
          <p className="mt-0.5 text-sm font-semibold text-stone-800">₹{dish.price}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-stone-500">
            <span className="font-semibold text-green-700">★ {dish.rating.toFixed(1)}</span>
            <span>{dish.prep_minutes} min</span>
            <SpiceMeter level={dish.spice_level} />
          </div>
          {dish.allergens.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {dish.allergens.map((a) => <Pill key={a} className="bg-stone-100 text-stone-600">{allergenLabel(a)}</Pill>)}
            </div>
          )}
        </div>

        <div className="relative w-28 shrink-0 self-start pb-4">
          <FoodImage src={dishPhoto(dish.name, dish.id, cuisine, 320)} cuisine={dishCuisine(dish.name, cuisine)} alt={dish.name} className={`aspect-square w-full rounded-2xl ${blocked ? "grayscale" : ""}`}>
            {blocked && <div className="absolute inset-0 grid place-items-center bg-black/45 text-white"><Lock size={20} /></div>}
          </FoodImage>
          {!blocked && (
            <div className="absolute inset-x-0 bottom-0 flex justify-center">
              {qty === 0 ? (
                <button onClick={() => onSet(1)} disabled={disabled || busy} className="flex h-9 w-24 items-center justify-center rounded-lg border border-stone-200 bg-white text-sm font-extrabold uppercase tracking-wide text-orange-600 shadow-md hover:border-orange-400 hover:bg-orange-50 disabled:opacity-50">
                  {busy ? <Loader2 size={15} className="animate-spin" /> : "ADD"}
                </button>
              ) : (
                <div className="flex h-9 w-24 items-center justify-between rounded-lg border border-orange-300 bg-white px-1 text-sm font-extrabold text-orange-600 shadow-md">
                  <button onClick={() => onSet(qty - 1)} disabled={disabled || busy} className="rounded p-1.5 hover:bg-orange-50 disabled:opacity-50" aria-label="Remove one"><Minus size={14} /></button>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <span className="tabular-nums">{qty}</span>}
                  <button onClick={() => onSet(qty + 1)} disabled={disabled || busy} className="rounded p-1.5 hover:bg-orange-50 disabled:opacity-50" aria-label="Add one more"><Plus size={14} /></button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {blocked && (
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 ring-1 ring-amber-200">
          <Lock size={12} className="shrink-0" /> Not available: this dish does not suit the host's dietary needs.
        </p>
      )}
    </div>
  );
}

/** Public group-order page: no login. A friend picks a name, adds dishes, and sees everyone's picks update live. */
export default function GroupPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code ?? "").toUpperCase();

  const [group, setGroup] = useState<GroupView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState("");
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; code?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { setName(window.localStorage.getItem(NAME_KEY) ?? ""); }, []);

  const load = useCallback(async () => {
    try { setGroup(await api<GroupView>(`/api/group/${code}`)); setLoadError(null); } catch (e) { setLoadError((e as Error).message); }
  }, [code]);

  // Live: refresh everyone's picks every 4 seconds.
  useEffect(() => {
    void load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  async function setQty(dish: GroupMenuDish, quantity: number) {
    setBusyDish(dish.id);
    setNotice(null);
    try {
      setGroup(await api<GroupView>(`/api/group/${code}/items`, { method: "POST", body: { guest_name: name, dish_id: dish.id, quantity } }));
    } catch (e) {
      setNotice({ message: (e as Error).message, code: e instanceof ApiError ? e.code : undefined });
    } finally {
      setBusyDish(null);
    }
  }

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const n = draft.trim();
    if (!n) return;
    window.localStorage.setItem(NAME_KEY, n);
    setName(n);
  };

  async function copyLink() {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  }

  const header = (
    <header className="flex items-center justify-between border-b border-stone-200 bg-white/80 px-4 py-3 backdrop-blur-xl">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/30"><Flame size={20} fill="currentColor" /></span>
        <span className="text-xl font-extrabold tracking-tight text-orange-500">twiggy</span>
        <span className="hidden rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-orange-700 sm:inline">GROUP ORDER</span>
      </div>
      <span className="rounded-full bg-stone-100 px-3 py-1 font-mono text-xs font-bold tracking-widest text-stone-700">{code}</span>
    </header>
  );

  if (loadError && !group) {
    return (
      <div className="min-h-dvh bg-stone-50">
        {header}
        <div className="mx-auto max-w-md p-8 text-center">
          <ShieldAlert className="mx-auto text-amber-500" size={36} />
          <h1 className="mt-3 text-xl font-extrabold text-stone-900">This group order is not available</h1>
          <p className="mt-1 text-sm text-stone-500">{loadError}. Ask your friend for a fresh link.</p>
        </div>
      </div>
    );
  }
  if (!group) return <div className="min-h-dvh bg-stone-50">{header}<div className="flex justify-center py-20 text-stone-400"><Loader2 className="animate-spin" /></div></div>;

  const open = group.status === "OPEN";
  const closedRestaurant = !group.restaurant.is_open;
  const mine = group.guests.find((g) => g.guest_name.toLowerCase() === name.trim().toLowerCase());
  const qtyOf = (dishId: string) => mine?.items.find((i) => i.dish_id === dishId)?.qty ?? 0;
  const menu = [...(group.menu ?? [])].sort((a, b) => Number(b.allowed_for_host) - Number(a.allowed_for_host) || b.rating - a.rating);

  return (
    <div className="min-h-dvh bg-stone-50 pb-16">
      {header}

      <FoodImage src={foodPhoto(group.restaurant.cuisine, group.restaurant.id, 1000)} cuisine={group.restaurant.cuisine} className="h-40 w-full sm:h-48" emojiClass="text-7xl">
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
        <div className="absolute inset-x-0 bottom-3 mx-auto max-w-5xl px-4 text-white">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-orange-300"><Users size={13} /> A friend is ordering from</p>
          <h1 className="truncate text-2xl font-extrabold drop-shadow sm:text-3xl">{group.restaurant.name}</h1>
          <p className="text-xs text-white/80">{group.restaurant.cuisine} · ★ {group.restaurant.rating.toFixed(1)} · {group.restaurant.open_hours}</p>
        </div>
      </FoodImage>

      <main className="mx-auto max-w-5xl space-y-4 p-4">
        {!open && <p className="rounded-xl bg-stone-800 px-4 py-3 text-sm font-medium text-white">The host has already put this group order into their cart, so adding is closed.</p>}
        {closedRestaurant && open && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">This restaurant is closed right now, so dishes cannot be added.</p>}

        {!name ? (
          <form onSubmit={join} className="tw-card mx-auto max-w-md space-y-3 p-5 text-center">
            <h2 className="text-lg font-extrabold text-stone-900">What should your friends call you?</h2>
            <p className="text-sm text-stone-500">No account needed. Pick your dishes and the host will place one order for everyone.</p>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={40} placeholder="Your name" autoFocus className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-center text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" />
            <button disabled={!draft.trim()} className="w-full rounded-xl bg-orange-500 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600 disabled:opacity-50">Join group order</button>
          </form>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-stone-900">Menu</h2>
                <p className="text-xs text-stone-500">Ordering as <span className="font-bold text-stone-800">{name}</span> · <button onClick={() => { window.localStorage.removeItem(NAME_KEY); setName(""); }} className="text-orange-600 hover:underline">change</button></p>
              </div>
              {notice && (
                <p role="alert" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
                  <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                  <span>{notice.message}{notice.code && <span className="ml-2 font-mono text-[11px] text-amber-700">[{notice.code}]</span>}</span>
                </p>
              )}
              <div className="grid gap-3 xl:grid-cols-2">
                {menu.map((d) => (
                  <GuestDish
                    key={d.id} dish={d} cuisine={group.restaurant.cuisine} qty={qtyOf(d.id)}
                    busy={busyDish === d.id} disabled={!open || closedRestaurant || !!busyDish}
                    onSet={(q) => setQty(d, q)}
                  />
                ))}
              </div>
            </section>

            <aside className="lg:sticky lg:top-4 lg:self-start">
              <section className="tw-card overflow-hidden">
                <div className="flex items-center justify-between bg-gradient-to-r from-[#1c1c1c] to-[#7c2d12] px-4 py-3 text-white">
                  <h2 className="text-sm font-extrabold">Everyone's picks</h2>
                  <span className="flex items-center gap-1.5 text-[11px] text-white/70"><span className="h-2 w-2 animate-pulse rounded-full bg-green-400" /> live</span>
                </div>
                <div className="space-y-2.5 p-4">
                  {group.guests.length === 0 ? (
                    <p className="py-4 text-center text-sm text-stone-400">Nothing added yet. Be the first!</p>
                  ) : (
                    group.guests.map((g) => (
                      <div key={g.guest_name} className={`rounded-xl border px-3 py-2.5 ${g.guest_name.toLowerCase() === name.toLowerCase() ? "border-orange-300 bg-orange-50" : "border-stone-200 bg-stone-50"}`}>
                        <div className="flex items-center justify-between text-sm font-bold text-stone-900">
                          <span>{g.guest_name}{g.guest_name.toLowerCase() === name.toLowerCase() && <span className="ml-1.5 text-[10px] font-bold uppercase text-orange-600">you</span>}</span>
                          <span className="tabular-nums">₹{g.subtotal_inr}</span>
                        </div>
                        <ul className="mt-1 space-y-0.5 text-xs text-stone-600">
                          {g.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-2"><span className="truncate">{i.qty} × {i.name}</span><span className="tabular-nums">₹{i.line_total}</span></li>)}
                        </ul>
                      </div>
                    ))
                  )}
                  <div className="flex items-center justify-between border-t border-dashed border-stone-200 pt-3 text-base font-extrabold text-stone-900">
                    <span>Grand total</span><span className="tabular-nums">₹{group.total_inr}</span>
                  </div>
                  <p className="text-[11px] text-stone-400">The host places one order and the bill is split by person as shown.</p>
                  <button onClick={copyLink} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 py-2 text-xs font-bold text-stone-600 hover:border-orange-300">
                    {copied ? <Check size={14} className="text-green-600" /> : <Copy size={14} />} {copied ? "Link copied" : "Invite more friends"}
                  </button>
                </div>
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
