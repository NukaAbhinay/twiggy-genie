"use client";

import { ArrowRight, Clock, Minus, Plus, ShoppingBag, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { api, type Cart } from "@/lib/api";
import { dishCuisine, dishPhoto } from "@/lib/foodVisuals";
import { VegMark } from "./ChatCards";
import { FoodImage } from "./FoodImage";

/** Live cart. State lives in the page so the desktop sidebar, the mobile drawer and every dish card share it. */
export function CartPanel({ token, cart, onCart, onCheckout, onGroup }: {
  onGroup?: () => void;
  token: string; cart: Cart | null; onCart: (c: Cart) => void; onCheckout: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function edit(fn: () => Promise<Cart>) {
    try { onCart(await fn()); setError(null); } catch (e) { setError((e as Error).message); }
  }
  const setQty = (id: string, qty: number) =>
    edit(() => api<Cart>(`/api/cart/items/${id}`, { token, method: "PATCH", body: { quantity: qty } }));
  const clear = () => edit(() => api<Cart>("/api/cart", { token, method: "DELETE" }));
  const has = !!cart && cart.items.length > 0;

  return (
    <section className="tw-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900"><ShoppingBag size={16} className="text-orange-500" /> Your cart</h3>
        {has && (
          <button onClick={clear} className="flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-red-600"><Trash2 size={12} /> Clear</button>
        )}
      </div>

      {!has ? (
        <div className="px-4 py-8 text-center">
          <div className="text-4xl">🛒</div>
          <p className="mt-2 text-sm font-semibold text-stone-700">Your cart is empty</p>
          <p className="mt-0.5 text-xs text-stone-400">Browse restaurants or ask Genie for something tasty.</p>
        </div>
      ) : (
        <>
          <div className="px-4 pt-3">
            {cart.restaurant && <p className="mb-3 text-xs font-semibold text-stone-500">From <span className="text-stone-800">{cart.restaurant.name}</span></p>}
            <ul className="space-y-3">
              {cart.items.map((i) => (
                <li key={i.id} className="flex items-center gap-3">
                  <FoodImage src={dishPhoto(i.name, i.id, null, 120)} cuisine={dishCuisine(i.name)} alt={i.name} className="h-12 w-12 shrink-0 rounded-xl" emojiClass="text-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-semibold leading-tight text-stone-900">
                      <VegMark type={i.veg_type as "veg" | "egg" | "nonveg"} /> <span className="truncate">{i.name}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-stone-500">₹{i.unit_price} each</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="flex items-center rounded-lg border border-orange-300 bg-white text-orange-600">
                      <button onClick={() => setQty(i.id, i.qty - 1)} className="rounded p-1.5 hover:bg-orange-50" aria-label="Decrease"><Minus size={13} /></button>
                      <span className="w-6 text-center text-xs font-extrabold tabular-nums">{i.qty}</span>
                      <button onClick={() => setQty(i.id, i.qty + 1)} className="rounded p-1.5 hover:bg-orange-50" aria-label="Increase"><Plus size={13} /></button>
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-stone-700">₹{i.line_total}</span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-1.5 border-t border-dashed border-stone-200 pt-3 text-sm">
              <div className="flex justify-between text-stone-600"><span>Item total</span><span className="tabular-nums">₹{cart.total_inr}</span></div>
              {cart.eta_minutes !== null && (
                <div className="flex justify-between text-stone-600"><span className="flex items-center gap-1"><Clock size={12} /> Delivery time</span><span>~{cart.eta_minutes} mins</span></div>
              )}
              <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-extrabold text-stone-900"><span>To pay</span><span className="tabular-nums">₹{cart.total_inr}</span></div>
            </div>
            {cart.requires_high_value_confirm && (
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 ring-1 ring-amber-200">Above ₹2,000: Genie will ask you to confirm twice before ordering.</p>
            )}
            {cart.budget_warning && (
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 ring-1 ring-amber-200">{cart.budget_warning}. You can still order.</p>
            )}
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          </div>

          <div className="sticky bottom-0 mt-3 border-t border-stone-100 bg-white/95 p-3 backdrop-blur">
            <button onClick={onCheckout} className="flex w-full items-center justify-between rounded-xl bg-orange-500 px-4 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600">
              <span>Preview order</span>
              <span className="flex items-center gap-1.5 tabular-nums">₹{cart.total_inr} <ArrowRight size={16} /></span>
            </button>
            <p className="mt-1.5 text-center text-[11px] text-stone-400">Genie shows the bill first. Nothing is ordered until you say yes.</p>
            {onGroup && (
              <button onClick={onGroup} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 py-2 text-xs font-bold text-stone-700 transition hover:border-orange-300 hover:text-orange-600">
                <Users size={14} /> Start a group order
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
