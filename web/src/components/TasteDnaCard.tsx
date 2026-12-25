"use client";

import { Dna, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type OrderView } from "@/lib/api";
import { dishCuisine, dishPhoto, matchCuisine } from "@/lib/foodVisuals";
import { FoodImage } from "./FoodImage";

interface Dna { orders: number; restaurant: string; dish: string; dishTimes: number; cuisine: string | null; avgSpend: number }

/** Everything here is computed from the user's real order history; cancelled orders do not count. */
export function deriveTasteDna(orders: OrderView[]): Dna | null {
  const real = orders.filter((o) => o.status !== "CANCELLED");
  if (!real.length) return null;

  const tally = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0];

  const restaurants = new Map<string, number>();
  const dishes = new Map<string, number>();
  const cuisines = new Map<string, number>();
  for (const o of real) {
    tally(restaurants, o.restaurant_name);
    for (const i of o.items) {
      tally(dishes, i.name, i.qty);
      const c = matchCuisine(i.name);
      if (c) tally(cuisines, c, i.qty);
    }
  }
  const [dish, dishTimes] = top(dishes);
  return {
    orders: real.length,
    restaurant: top(restaurants)[0],
    dish, dishTimes,
    cuisine: cuisines.size ? top(cuisines)[0] : null,
    avgSpend: Math.round(real.reduce((s, o) => s + o.total_inr, 0) / real.length),
  };
}

export function TasteDnaCard({ token, refreshKey, onReorder }: { token: string; refreshKey: number; onReorder: () => void }) {
  const [orders, setOrders] = useState<OrderView[]>([]);

  useEffect(() => {
    let alive = true;
    api<OrderView[]>("/api/orders", { token }).then((o) => alive && setOrders(o)).catch(() => {});
    return () => { alive = false; };
  }, [token, refreshKey]);

  const dna = deriveTasteDna(orders);
  if (!dna) return null;

  return (
    <section className="tw-card overflow-hidden">
      <div className="flex items-center gap-2 bg-gradient-to-r from-[#1c1c1c] to-[#4a1d07] px-4 py-2.5 text-white">
        <Dna size={16} className="text-orange-300" />
        <h3 className="text-sm font-extrabold">Your Taste DNA</h3>
        <span className="ml-auto text-[11px] text-white/60">from {dna.orders} order{dna.orders > 1 ? "s" : ""}</span>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex items-center gap-3">
          <FoodImage src={dishPhoto(dna.dish, dna.dish, null, 160)} cuisine={dishCuisine(dna.dish)} alt={dna.dish} className="h-14 w-14 shrink-0 rounded-2xl" emojiClass="text-2xl" />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-orange-600">Most ordered</p>
            <p className="truncate text-sm font-extrabold text-stone-900">{dna.dish}</p>
            <p className="text-xs text-stone-500">{dna.dishTimes} time{dna.dishTimes > 1 ? "s" : ""}</p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-stone-50 px-3 py-2"><dt className="text-stone-500">Favorite restaurant</dt><dd className="mt-0.5 truncate font-bold text-stone-900">{dna.restaurant}</dd></div>
          <div className="rounded-xl bg-stone-50 px-3 py-2"><dt className="text-stone-500">Avg. order spend</dt><dd className="mt-0.5 font-bold tabular-nums text-stone-900">₹{dna.avgSpend}</dd></div>
          {dna.cuisine && <div className="col-span-2 rounded-xl bg-stone-50 px-3 py-2"><dt className="text-stone-500">Favorite cuisine</dt><dd className="mt-0.5 font-bold text-stone-900">{dna.cuisine}</dd></div>}
        </dl>

        <button onClick={onReorder} className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-2.5 text-sm font-extrabold uppercase tracking-wide text-white shadow-md shadow-orange-500/25 transition hover:bg-orange-600">
          <RotateCcw size={15} /> Reorder my usual
        </button>
      </div>
    </section>
  );
}
