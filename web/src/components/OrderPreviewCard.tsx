"use client";

import { AlertTriangle, Clock, MapPin, ReceiptText } from "lucide-react";
import type { Cart } from "@/lib/api";

export interface Preview {
  confirmation_id: string;
  expires_at: string;
  cart: Cart;
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
}

export function OrderPreviewCard({ preview, active, onReply }: { preview: Preview; active: boolean; onReply: (text: string) => void }) {
  const high = preview.requires_high_value_confirm;
  return (
    <div className={`my-2 overflow-hidden rounded-xl border bg-white shadow-sm ${active ? "border-orange-300" : "border-stone-200 opacity-70"}`}>
      <div className="flex items-center gap-2 border-b border-stone-100 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900">
        <ReceiptText size={15} /> Order preview{preview.cart.restaurant ? `: ${preview.cart.restaurant.name}` : ""}
      </div>
      <ul className="divide-y divide-stone-100 px-3 text-sm">
        {preview.cart.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-1.5">
            <span>{i.qty} x {i.name}</span>
            <span className="tabular-nums text-stone-600">₹{i.line_total}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-1 border-t border-stone-100 px-3 py-2 text-sm">
        <div className="flex justify-between font-semibold"><span>Total</span><span className="tabular-nums">₹{preview.total_inr}</span></div>
        <div className="flex items-center gap-1.5 text-xs text-stone-500"><Clock size={12} /> About {preview.eta_minutes} min</div>
        <div className="flex items-start gap-1.5 text-xs text-stone-500"><MapPin size={12} className="mt-0.5 shrink-0" /> {preview.delivery_address} (from your profile)</div>
      </div>
      {high && (
        <div className="mx-3 mb-2 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>This order is above ₹2,000, so Genie will ask you to confirm the amount a second time.</span>
        </div>
      )}
      {active && (
        <div className="flex flex-wrap gap-2 border-t border-stone-100 px-3 py-2">
          <button onClick={() => onReply("Yes, place the order")} className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600">
            Yes, place order
          </button>
          {high && (
            <button onClick={() => onReply(`Yes, I re-confirm the high-value order total of ₹${preview.total_inr}`)} className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-900 hover:bg-amber-100">
              Yes, re-confirm ₹{preview.total_inr}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
