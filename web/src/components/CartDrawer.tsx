"use client";

import { Trash2, X } from "lucide-react";
import { type Cart } from "@/lib/api";
import { dishCuisine, dishPhoto } from "@/lib/foodVisuals";
import { FoodImage } from "./FoodImage";

/** Swiggy-style floating white View Cart card with emerald green CTA pill and quick-clear button. */
export function CartBar({ cart, onOpen, onClear }: {
  cart: Cart | null;
  onOpen: () => void;
  onClear?: () => void;
}) {
  if (!cart || cart.item_count === 0) return null;
  const first = cart.items[0];
  const restName = cart.restaurant?.name ?? "Your Cart";

  return (
    <div className="tw-slide-up fixed inset-x-3 bottom-3 z-30 mx-auto max-w-md transition-all duration-300 ease-out md:left-auto md:right-5 md:w-[390px]">
      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_12px_36px_rgba(15,23,42,0.16)] ring-1 ring-stone-200/90">
        {/* Top subtle accent strip */}
        <div className="flex items-center gap-2 border-b border-orange-100 bg-gradient-to-r from-orange-50 via-amber-50/60 to-white px-3.5 py-1.5">
          <span className="rounded bg-[#FC8019] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">LIVE</span>
          <span className="truncate text-[11px] font-bold text-[#c2410c]">
            Diet &amp; allergen guardrails verified {"\u2192"} Ready to checkout
          </span>
        </div>

        {/* Main Swiggy-style cart row */}
        <div className="flex items-center justify-between gap-2.5 px-3.5 py-2.5">
          <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
            <FoodImage
              src={dishPhoto(first?.name ?? restName, first?.id ?? "cart", null, 120)}
              cuisine={dishCuisine(first?.name ?? restName)}
              alt={restName}
              className="h-10 w-10 shrink-0 rounded-full ring-2 ring-stone-100"
              emojiClass="text-lg"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold leading-tight text-stone-900">{restName}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-stone-500 underline decoration-stone-300 underline-offset-2">
                View cart details
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpen}
              className="rounded-xl bg-[#1BA672] px-3.5 py-2 text-center text-white shadow-md shadow-emerald-600/20 transition duration-200 hover:bg-[#168f61] active:scale-95"
            >
              <span className="block text-xs font-extrabold leading-none">View Cart</span>
              <span className="mt-1 block text-[10px] font-semibold leading-none text-white/90 tabular-nums">
                {cart.item_count} {cart.item_count === 1 ? "item" : "items"} {"\u00B7"} {"\u20B9"}{cart.total_inr}
              </span>
            </button>

            {onClear && (
              <button
                type="button"
                onClick={onClear}
                aria-label="Clear cart"
                title="Clear cart"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-500 transition duration-200 hover:bg-red-50 hover:text-red-600 active:scale-95"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Smooth slide-over cart drawer for both desktop and mobile. */
export function CartSheet({ open, onClose, children }: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <div className="tw-fade-in fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] transition-opacity duration-200" onClick={onClose} />
      <aside className="tw-slide-right fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-stone-50 shadow-2xl transition-transform duration-300 ease-out">
        <div className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3">
          <h2 className="text-sm font-extrabold text-stone-900">Your Cart &amp; Orders</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="rounded-full p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">{children}</div>
      </aside>
    </>
  );
}