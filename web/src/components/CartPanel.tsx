"use client";

import { Clock, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type Cart } from "@/lib/api";

/** Live cart. Refetches whenever `refreshKey` changes (after Genie tool calls) and on every local edit. */
export function CartPanel({ token, refreshKey }: { token: string; refreshKey: number }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setCart(await api<Cart>("/api/cart", { token })); setError(null); } catch (e) { setError((e as Error).message); }
  }, [token]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  async function edit(fn: () => Promise<Cart>) {
    try { setCart(await fn()); setError(null); } catch (e) { setError((e as Error).message); }
  }
  const setQty = (id: string, qty: number) =>
    edit(() => api<Cart>(`/api/cart/items/${id}`, { token, method: "PATCH", body: { quantity: qty } }));
  const clear = () => edit(() => api<Cart>("/api/cart", { token, method: "DELETE" }));

  return (
    <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ShoppingBag size={15} className="text-orange-500" /> Your cart</h3>
        {cart && cart.items.length > 0 && (
          <button onClick={clear} className="flex items-center gap-1 text-xs text-stone-500 hover:text-red-600"><Trash2 size={12} /> Clear</button>
        )}
      </div>

      {!cart || cart.items.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-stone-400">Your cart is empty. Ask Genie for something tasty.</p>
      ) : (
        <div className="px-4 py-3">
          {cart.restaurant && <p className="mb-2 text-xs font-medium text-stone-500">{cart.restaurant.name}</p>}
          <ul className="space-y-2.5">
            {cart.items.map((i) => (
              <li key={i.id} className="flex items-center gap-2 text-sm">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm border ${i.veg_type === "veg" ? "border-green-600 bg-green-500" : i.veg_type === "egg" ? "border-amber-500 bg-amber-400" : "border-red-600 bg-red-500"}`} title={i.veg_type} />
                <span className="min-w-0 flex-1 truncate">{i.name}</span>
                <span className="flex items-center rounded-lg border border-stone-200">
                  <button onClick={() => setQty(i.id, i.qty - 1)} className="p-1 text-stone-500 hover:text-orange-600" aria-label="Decrease"><Minus size={13} /></button>
                  <span className="w-6 text-center text-xs tabular-nums">{i.qty}</span>
                  <button onClick={() => setQty(i.id, i.qty + 1)} className="p-1 text-stone-500 hover:text-orange-600" aria-label="Increase"><Plus size={13} /></button>
                </span>
                <span className="w-14 text-right tabular-nums text-stone-700">₹{i.line_total}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-3 text-sm font-semibold">
            <span>Total</span><span className="tabular-nums">₹{cart.total_inr}</span>
          </div>
          {cart.eta_minutes !== null && (
            <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><Clock size={12} /> About {cart.eta_minutes} min</p>
          )}
          {cart.requires_high_value_confirm && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">Above ₹2,000: needs a second confirmation before ordering.</p>
          )}
        </div>
      )}
      {error && <p className="px-4 pb-3 text-xs text-red-600">{error}</p>}
    </section>
  );
}
