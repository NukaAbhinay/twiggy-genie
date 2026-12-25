"use client";

import { Bike, ChefHat, ChevronUp, PackageCheck, Receipt, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_URL, type OrderView } from "@/lib/api";
import { OrderTracker } from "./OrderTracker";

const TOTAL_SECONDS = 90;
const LABEL: Record<string, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Order accepted",
  PREPARING: "Preparing your food",
  OUT_FOR_DELIVERY: "Rider on the way",
  DELIVERED: "Order arrived! Tap to rate",
};

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.ceil(sec % 60))).padStart(2, "0")}`;

/** Swiggy-style floating live order bar that follows you across Browse, Genie, and Lab. */
export function ActiveOrderPill({ token, refreshKey, onOrderChange, hasCartBar }: {
  token: string;
  refreshKey: number;
  onOrderChange: () => void;
  hasCartBar: boolean;
}) {
  const [active, setActive] = useState<OrderView | null>(null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [, setTick] = useState(0);
  const base = useRef<{ elapsed: number; at: number }>({ elapsed: 0, at: performance.now() });

  const fetchActive = useCallback(() => {
    api<OrderView[]>("/api/orders", { token })
      .then((orders) => {
        const liveOrder = orders.find((o) => !o.is_final && o.status !== "CANCELLED");
        if (liveOrder) {
          base.current = { elapsed: liveOrder.elapsed_seconds ?? 0, at: performance.now() };
          setActive(liveOrder);
          return;
        }
        setActive((prev) => {
          if (!prev) return null;
          const updated = orders.find((o) => o.order_id === prev.order_id);
          return updated && updated.status === "DELIVERED" ? updated : null;
        });
      })
      .catch(() => { });
  }, [token]);

  // Fetch on mount, on refreshKey change, and immediately on manual/Genie order placement
  useEffect(() => { fetchActive(); }, [fetchActive, refreshKey]);
  useEffect(() => {
    const onPlaced = () => fetchActive();
    window.addEventListener("twiggy:order-placed", onPlaced);
    const poll = setInterval(fetchActive, 5000);
    return () => {
      window.removeEventListener("twiggy:order-placed", onPlaced);
      clearInterval(poll);
    };
  }, [fetchActive]);

  const orderId = active?.order_id ?? null;
  const isFinal = active?.is_final ?? true;

  // Live SSE updates for the pill
  useEffect(() => {
    if (!orderId || isFinal) return;
    const es = new EventSource(`${API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener("status", (e) => {
      const o = JSON.parse((e as MessageEvent).data) as OrderView;
      base.current = { elapsed: o.elapsed_seconds ?? base.current.elapsed, at: performance.now() };
      setActive(o);
      if (o.is_final) onOrderChange();
    });
    es.addEventListener("end", () => es.close());
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, isFinal, token]);

  useEffect(() => {
    if (!active || active.is_final) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);

  if (!active || active.status === "CANCELLED" || active.order_id === dismissedId) return null;

  const elapsed = active.status === "DELIVERED"
    ? TOTAL_SECONDS
    : Math.min(TOTAL_SECONDS, base.current.elapsed + (performance.now() - base.current.at) / 1000);
  const remaining = Math.max(0, TOTAL_SECONDS - elapsed);
  const delivered = active.status === "DELIVERED";
  const pct = delivered ? 100 : Math.min(100, Math.round((elapsed / TOTAL_SECONDS) * 100));

  const StatusIcon =
    delivered ? PackageCheck
      : active.status === "OUT_FOR_DELIVERY" ? Bike
        : active.status === "PREPARING" ? ChefHat
          : Receipt;

  return (
    <>
      <div className={`tw-slide-up fixed left-3 right-3 z-30 md:left-5 md:right-auto md:w-[350px] ${hasCartBar ? "bottom-28 md:bottom-4" : "bottom-4"}`}>
        <div className="overflow-hidden rounded-2xl bg-[#18181b] text-white shadow-[0_14px_38px_rgba(0,0,0,0.28)] ring-1 ring-white/15">
          <div className="flex items-center gap-3 px-3.5 py-2.5">
            <button type="button" onClick={() => setModalOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left active:scale-[0.99]">
              <span className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-xl ${delivered ? "bg-[#1BA672]" : "bg-[#FC8019]"}`}>
                <StatusIcon size={18} className="text-white" />
                {!delivered && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-emerald-400" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-extrabold leading-tight text-white">
                  {LABEL[active.status] ?? active.status}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-stone-300">
                  {active.restaurant_name} {"\u00B7"} {delivered ? "Delivered" : `${mmss(remaining)} left`}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-orange-300">
                Track <ChevronUp size={13} />
              </span>
            </button>
            {delivered && (
              <button
                type="button"
                onClick={() => setDismissedId(active.order_id)}
                className="rounded-full p-1 text-stone-400 hover:bg-white/10 hover:text-white"
                aria-label="Dismiss order bar"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="h-1 w-full bg-white/10">
            <div className={`h-full transition-[width] duration-500 ${delivered ? "bg-[#1BA672]" : "bg-[#FC8019]"}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {modalOpen && (
        <div className="tw-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs" onClick={() => setModalOpen(false)}>
          <div className="tw-slide-up relative max-h-[90dvh] w-full max-w-xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute right-3 top-5 z-10 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
              aria-label="Close tracker"
            >
              <X size={16} />
            </button>
            <OrderTracker orderId={active.order_id} token={token} onChange={onOrderChange} />
          </div>
        </div>
      )}
    </>
  );
}