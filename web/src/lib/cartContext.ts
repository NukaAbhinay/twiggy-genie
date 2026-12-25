"use client";

import { createContext, useContext } from "react";
import type { Cart } from "./api";

/** Shared live cart so every dish card (chat, browse, agent mode) shows the same ADD / stepper state. */
export interface CartCtxValue { token: string; cart: Cart | null; setCart: (c: Cart) => void }

const Ctx = createContext<CartCtxValue | null>(null);
export const CartProvider = Ctx.Provider;

export function useCartCtx(): CartCtxValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCartCtx must be used inside <CartProvider>");
  return v;
}

export const qtyIn = (cart: Cart | null, dishId: string) => cart?.items.find((i) => i.id === dishId)?.qty ?? 0;
