"use client";

import { ArrowRight, CheckCircle2, Clock, Lock, Minus, Plus, ShoppingBag, Sparkles, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { api, type Cart } from "@/lib/api";
import { dishCuisine, dishPhoto } from "@/lib/foodVisuals";
import { VegMark } from "./ChatCards";
import { FoodImage } from "./FoodImage";
import { OrderTracker } from "./OrderTracker";

interface ManualPreview {
  confirmation_id: string;
  expires_at: string;
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
}

interface PlacedOrder {
  order_id: string;
}

/** Live cart with direct manual checkout (same backend confirmation_id guardrails) + Genie checkout + Group Order. */
export function CartPanel({ token, cart, onCart, onCheckout, onGroup, onOrderPlaced }: {
  onGroup?: () => void;
  onOrderPlaced?: () => void;
  token: string; cart: Cart | null; onCart: (c: Cart) => void; onCheckout: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ManualPreview | null>(null);
  const [highValChecked, setHighValChecked] = useState(false);
  const [working, setWorking] = useState(false);
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);

  async function edit(fn: () => Promise<Cart>) {
    try {
      setPreview(null);
      setHighValChecked(false);
      onCart(await fn());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const setQty = (id: string, qty: number) =>
    edit(() => api<Cart>(`/api/cart/items/${id}`, { token, method: "PATCH", body: { quantity: qty } }));
  const clear = () => edit(() => api<Cart>("/api/cart", { token, method: "DELETE" }));
  const has = !!cart && cart.items.length > 0;

  async function startManualPreview() {
    setWorking(true);
    setError(null);
    setHighValChecked(false);
    try {
      const p = await api<ManualPreview>("/api/orders/preview", { token, method: "POST" });
      setPreview(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  async function confirmManualOrder() {
    if (!preview) return;
    setWorking(true);
    setError(null);
    try {
      const placed = await api<PlacedOrder>("/api/orders", {
        token,
        method: "POST",
        body: {
          confirmation_id: preview.confirmation_id,
          ...(preview.requires_high_value_confirm ? { high_value_confirmed: highValChecked } : {}),
        },
      });
      setPreview(null);
      setHighValChecked(false);
      setPlacedOrderId(placed.order_id); window.dispatchEvent(new Event("twiggy:order-placed"));
      const updated = await api<Cart>("/api/cart", { token });
      onCart(updated);
      onOrderPlaced?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="tw-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
          <ShoppingBag size={16} className="text-orange-500" /> Your cart
        </h3>
        {has && (
          <button onClick={clear} className="flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-red-600">
            <Trash2 size={12} /> Clear
          </button>
        )}
      </div>

      {placedOrderId && (
        <div className="border-b border-stone-200 bg-stone-50 px-3 py-2">
          <div className="mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-green-700">
              <CheckCircle2 size={14} /> Order placed directly!
            </span>
            <button onClick={() => setPlacedOrderId(null)} className="text-[11px] font-semibold text-stone-500 hover:text-stone-800">Hide tracker</button>
          </div>
          <OrderTracker orderId={placedOrderId} token={token} />
        </div>
      )}

      {!has ? (
        <div className="px-4 py-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-orange-50 text-orange-500">
            <ShoppingBag size={24} />
          </div>
          <p className="mt-2 text-sm font-semibold text-stone-700">Your cart is empty</p>
          <p className="mt-0.5 text-xs text-stone-400">Browse restaurants to order directly, or ask Genie.</p>
        </div>
      ) : (
        <>
          <div className="px-4 pt-3">
            {cart.restaurant && (
              <p className="mb-3 text-xs font-semibold text-stone-500">
                From <span className="text-stone-800">{cart.restaurant.name}</span>
              </p>
            )}
            <ul className="space-y-3">
              {cart.items.map((i) => (
                <li key={i.id} className="flex items-center gap-3">
                  <FoodImage src={dishPhoto(i.name, i.id, null, 120)} cuisine={dishCuisine(i.name)} alt={i.name} className="h-12 w-12 shrink-0 rounded-xl" emojiClass="text-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-semibold leading-tight text-stone-900">
                      <VegMark type={i.veg_type as "veg" | "egg" | "nonveg"} /> <span className="truncate">{i.name}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-stone-500">{"\u20B9"}{i.unit_price} each</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="flex items-center rounded-lg border border-orange-300 bg-white text-orange-600">
                      <button onClick={() => setQty(i.id, i.qty - 1)} className="rounded p-1.5 hover:bg-orange-50" aria-label="Decrease"><Minus size={13} /></button>
                      <span className="w-6 text-center text-xs font-extrabold tabular-nums">{i.qty}</span>
                      <button onClick={() => setQty(i.id, i.qty + 1)} className="rounded p-1.5 hover:bg-orange-50" aria-label="Increase"><Plus size={13} /></button>
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-stone-700">{"\u20B9"}{i.line_total}</span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-1.5 border-t border-dashed border-stone-200 pt-3 text-sm">
              <div className="flex justify-between text-stone-600"><span>Item total</span><span className="tabular-nums">{"\u20B9"}{cart.total_inr}</span></div>
              {cart.eta_minutes !== null && (
                <div className="flex justify-between text-stone-600"><span className="flex items-center gap-1"><Clock size={12} /> Delivery time</span><span>~{cart.eta_minutes} mins</span></div>
              )}
              <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-extrabold text-stone-900"><span>To pay</span><span className="tabular-nums">{"\u20B9"}{cart.total_inr}</span></div>
            </div>
            {cart.requires_high_value_confirm && (
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 ring-1 ring-amber-200">
                Above {"\u20B9"}2,000: requires explicit double confirmation before ordering.
              </p>
            )}
            {cart.budget_warning && (
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 ring-1 ring-amber-200">
                {cart.budget_warning}. You can still order.
              </p>
            )}
            {error && <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{error}</p>}
          </div>

          <div className="sticky bottom-0 mt-3 border-t border-stone-100 bg-white/95 p-3 backdrop-blur">
            {preview ? (
              <div className="space-y-2.5 rounded-xl border border-orange-200 bg-orange-50/70 p-3">
                <div className="flex items-center justify-between text-xs font-bold text-stone-800">
                  <span>Confirm direct order</span>
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-orange-700 ring-1 ring-orange-200">5m lock</span>
                </div>
                <p className="flex items-start gap-1.5 text-xs text-stone-600">
                  <Lock size={12} className="mt-0.5 shrink-0 text-green-600" />
                  <span>Delivering to <strong className="text-stone-800">{preview.delivery_address}</strong> (~{preview.eta_minutes} mins)</span>
                </p>
                {preview.requires_high_value_confirm && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-amber-100/80 p-2 text-xs font-semibold text-amber-900">
                    <input
                      type="checkbox"
                      checked={highValChecked}
                      onChange={(e) => setHighValChecked(e.target.checked)}
                      className="mt-0.5 accent-orange-600"
                    />
                    <span>I confirm placing this high-value order of {"\u20B9"}{preview.total_inr} (above {"\u20B9"}2,000).</span>
                  </label>
                )}
                <div className="flex gap-2">
                  <button
                    disabled={working || (preview.requires_high_value_confirm && !highValChecked)}
                    onClick={confirmManualOrder}
                    className="flex-1 rounded-xl bg-green-600 px-3 py-2.5 text-xs font-extrabold uppercase tracking-wide text-white shadow-md hover:bg-green-700 disabled:opacity-45"
                  >
                    {working ? "Placing..." : `Confirm & Pay \u20B9${preview.total_inr}`}
                  </button>
                  <button
                    disabled={working}
                    onClick={() => setPreview(null)}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  disabled={working}
                  onClick={startManualPreview}
                  className="flex w-full items-center justify-between rounded-xl bg-[#FC8019] px-4 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600 disabled:opacity-50"
                >
                  <span>{working ? "Checking cart..." : "Place order"}</span>
                  <span className="flex items-center gap-1.5 tabular-nums">{"\u20B9"}{cart.total_inr} <ArrowRight size={16} /></span>
                </button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button onClick={onCheckout} className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 py-2 text-xs font-bold text-stone-700 transition hover:border-orange-300 hover:text-orange-600">
                    <Sparkles size={13} /> Ask Genie
                  </button>
                  {onGroup && (
                    <button onClick={onGroup} className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 py-2 text-xs font-bold text-stone-700 transition hover:border-orange-300 hover:text-orange-600">
                      <Users size={13} /> Group order
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}