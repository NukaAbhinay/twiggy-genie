"use client";

import { ChevronUp, ShoppingBag, X } from "lucide-react";
import type { Cart } from "@/lib/api";

/** Floating bottom cart button for screens below `lg`; only shown while the cart has items. */
export function CartBar({ cart, onOpen }: { cart: Cart | null; onOpen: () => void }) {
  if (!cart || cart.item_count === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
      <button
        onClick={onOpen}
        className="flex w-full items-center justify-between rounded-xl bg-orange-500 px-4 py-3 text-white shadow-lg shadow-orange-500/30 transition active:scale-[0.99]"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ShoppingBag size={16} /> {cart.item_count} item{cart.item_count > 1 ? "s" : ""} · ₹{cart.total_inr}
        </span>
        <span className="flex items-center gap-1 text-sm font-bold uppercase tracking-wide">View cart <ChevronUp size={16} /></span>
      </button>
    </div>
  );
}

/** Slide-up drawer holding the cart and recent orders on small screens. */
export function CartSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Your cart">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="sheet-up absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-stone-50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300" />
        <button onClick={onClose} className="absolute right-4 top-4 rounded-full p-1 text-stone-500 hover:bg-stone-200" aria-label="Close cart"><X size={18} /></button>
        <div className="space-y-4">{children}</div>
      </div>
    </div>
  );
}
