"use client";

import { AlertTriangle, Clock, Lock } from "lucide-react";
import type { Cart } from "@/lib/api";
import { VegMark } from "./ChatCards";

export interface Preview {
  confirmation_id: string;
  expires_at: string;
  cart: Cart;
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
}

/** Dashed tear line with half-circle notches at both edges, like a printed receipt. */
export function TearLine() {
  return (
    <div className="relative -mx-4 my-3">
      <div className="mx-3 border-t-2 border-dashed border-stone-200" />
      <span className="absolute -left-2 -top-2 h-4 w-4 rounded-full bg-stone-50 shadow-[inset_-1px_0_0_#e9e3da]" />
      <span className="absolute -right-2 -top-2 h-4 w-4 rounded-full bg-stone-50 shadow-[inset_1px_0_0_#e9e3da]" />
    </div>
  );
}

export function OrderPreviewCard({ preview, active, onReply }: { preview: Preview; active: boolean; onReply: (text: string) => void }) {
  const high = preview.requires_high_value_confirm;
  return (
    <div className={`my-3 max-w-md overflow-hidden rounded-2xl bg-white shadow-[0_10px_34px_rgba(28,28,28,0.12)] ring-1 ring-stone-200 ${active ? "" : "opacity-70"}`}>
      <div className="flex items-center justify-between bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-3 text-white">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/80">Order summary</p>
          <p className="truncate text-base font-extrabold">{preview.cart.restaurant?.name ?? "Your order"}</p>
        </div>
        <span className="text-2xl">🧾</span>
      </div>

      <div className="px-4 pt-3">
        <ul className="space-y-2 text-sm">
          {preview.cart.items.map((i) => (
            <li key={i.id} className="flex items-start gap-2">
              <span className="mt-0.5"><VegMark type={i.veg_type as "veg" | "egg" | "nonveg"} /></span>
              <span className="min-w-0 flex-1 text-stone-800"><span className="font-semibold">{i.qty} ×</span> {i.name}</span>
              <span className="tabular-nums text-stone-700">₹{i.line_total}</span>
            </li>
          ))}
        </ul>

        <TearLine />

        <div className="space-y-1 text-sm">
          <div className="flex justify-between text-stone-600"><span>Item total</span><span className="tabular-nums">₹{preview.total_inr}</span></div>
          <div className="flex justify-between text-base font-extrabold text-stone-900"><span>To pay</span><span className="tabular-nums">₹{preview.total_inr}</span></div>
        </div>

        <TearLine />

        <div className="space-y-1.5 pb-3 text-xs text-stone-600">
          <p className="flex items-start gap-1.5">
            <Lock size={13} className="mt-0.5 shrink-0 text-green-600" />
            <span><span className="font-bold text-stone-800">Profile-locked address:</span> {preview.delivery_address}</span>
          </p>
          <p className="flex items-center gap-1.5"><Clock size={13} className="shrink-0" /> Arrives in about <span className="font-bold text-stone-800">{preview.eta_minutes} mins</span></p>
        </div>
      </div>

      {high && (
        <div className="mx-4 mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span><span className="font-bold">High-value order.</span> This is above ₹2,000, so Genie will ask you to confirm the amount a second time.</span>
        </div>
      )}

      {preview.cart.budget_warning && (
        <div className="mx-4 mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{preview.cart.budget_warning}. This is only a heads-up, you can still place the order.</span>
        </div>
      )}

      {active && (
        <div className="flex flex-col gap-2 border-t border-dashed border-stone-200 bg-stone-50 px-4 py-3">
          <button onClick={() => onReply("Yes, place the order")} className="w-full rounded-xl bg-orange-500 py-2.5 text-sm font-extrabold uppercase tracking-wide text-white shadow-md shadow-orange-500/25 transition hover:bg-orange-600">
            Yes, place order · ₹{preview.total_inr}
          </button>
          {high && (
            <button onClick={() => onReply(`Yes, I re-confirm the high-value order total of ₹${preview.total_inr}`)} className="w-full rounded-xl border-2 border-amber-400 bg-amber-50 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100">
              Yes, re-confirm ₹{preview.total_inr}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
