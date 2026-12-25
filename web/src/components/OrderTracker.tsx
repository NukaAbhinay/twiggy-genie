"use client";

import { Check, ChefHat, ClipboardCheck, Lock, PackageCheck, Receipt, Bike, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, API_URL, type OrderView } from "@/lib/api";

const STEPS = [
  { status: "PLACED", label: "Placed", Icon: Receipt, at: 0 },
  { status: "ACCEPTED", label: "Accepted", Icon: ClipboardCheck, at: 15 },
  { status: "PREPARING", label: "Preparing", Icon: ChefHat, at: 35 },
  { status: "OUT_FOR_DELIVERY", label: "On the way", Icon: Bike, at: 60 },
  { status: "DELIVERED", label: "Delivered", Icon: PackageCheck, at: 90 },
] as const;

/** The server simulator delivers 90 seconds after the order is placed. */
const TOTAL_SECONDS = 90;
const HEADLINE: Record<string, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Restaurant accepted your order",
  PREPARING: "Preparing your food",
  OUT_FOR_DELIVERY: "Your rider is on the way",
  DELIVERED: "Delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled",
};
const CANCELLABLE = ["PLACED", "ACCEPTED", "PREPARING"];

const stageAt = (sec: number) => STEPS.reduce((cur, s) => (sec >= s.at ? s.status : cur), "PLACED" as (typeof STEPS)[number]["status"]);

/** Position of the rider on the route bar (0-100). Each stage owns a quarter of the bar and the rider glides within it. */
function progressAt(sec: number): number {
  if (sec <= 0) return 0;
  if (sec >= TOTAL_SECONDS) return 100;
  for (let i = 0; i < STEPS.length - 1; i++) {
    const a = STEPS[i].at, b = STEPS[i + 1].at;
    if (sec < b) return (i + (sec - a) / (b - a)) * 25;
  }
  return 100;
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.ceil(sec % 60))).padStart(2, "0")}`;

/** G3 Live Delivery Radar: rider glides along the 5 stages, driven by the server's SSE stream (EventSource cannot set headers, so ?token=). */
export function OrderTracker({ orderId, token, onChange }: { orderId: string; token: string; onChange?: () => void }) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const base = useRef<{ elapsed: number; at: number }>({ elapsed: 0, at: performance.now() });

  useEffect(() => {
    const es = new EventSource(`${API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener("status", (e) => {
      const o = JSON.parse((e as MessageEvent).data) as OrderView;
      base.current = { elapsed: o.elapsed_seconds ?? base.current.elapsed, at: performance.now() };
      setOrder(o);
      onChange?.();
    });
    es.addEventListener("end", () => { es.close(); setLive(false); });
    es.onerror = () => { if (es.readyState === EventSource.CLOSED) setLive(false); };
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, token]);

  const final = order?.is_final ?? false;
  const cancelled = order?.status === "CANCELLED";

  // Smooth local clock between the server's 3-second pushes.
  useEffect(() => {
    if (final) return;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [final]);

  const elapsed = order?.status === "DELIVERED" ? TOTAL_SECONDS
    : final ? base.current.elapsed
      : Math.min(TOTAL_SECONDS, base.current.elapsed + (performance.now() - base.current.at) / 1000);
  const status = final ? (order?.status ?? "PLACED") : stageAt(elapsed);
  const idx = STEPS.findIndex((s) => s.status === status);
  const pos = status === "DELIVERED" ? 100 : progressAt(elapsed);
  const remaining = Math.max(0, TOTAL_SECONDS - elapsed);
  const delivered = status === "DELIVERED";

  async function cancel() {
    setError(null);
    try {
      const o = await api<OrderView>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { token, method: "POST" });
      base.current = { elapsed: o.elapsed_seconds ?? base.current.elapsed, at: performance.now() };
      setOrder(o);
      onChange?.();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="my-3 max-w-xl overflow-hidden rounded-2xl bg-white shadow-[0_10px_34px_rgba(28,28,28,0.12)] ring-1 ring-stone-200">
      <div className="flex items-center justify-between bg-gradient-to-r from-[#1c1c1c] to-[#3a1d0a] px-4 py-2.5 text-white">
        <span className="text-xs font-extrabold uppercase tracking-[0.2em]">Live Delivery Radar</span>
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80">
          {live && !final && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" /></span>}
          {cancelled ? "Cancelled" : delivered ? "Delivered" : live ? "LIVE" : "Offline"} · {orderId}
        </span>
      </div>

      <div className="px-4 pb-1 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className={`text-base font-extrabold leading-tight ${cancelled ? "text-red-600" : delivered ? "text-green-700" : "text-stone-900"}`}>{HEADLINE[status] ?? status}</p>
            {order && <p className="mt-0.5 text-xs text-stone-500">Quoted ETA {order.eta_minutes} mins · demo simulator delivers in {TOTAL_SECONDS} seconds</p>}
          </div>
          {!cancelled && (
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">{delivered ? "Arrived" : "Arriving in"}</p>
              <p className={`font-mono text-2xl font-extrabold tabular-nums ${delivered ? "text-green-600" : "text-orange-600"}`}>{delivered ? "0:00" : mmss(remaining)}</p>
            </div>
          )}
        </div>

        {cancelled ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-3 text-sm text-red-700"><XCircle size={18} /> This order was cancelled and the radar stopped.</div>
        ) : (
          <div className="relative mx-7 mb-9 mt-5 h-[72px]" aria-label={`Delivery progress ${Math.round(pos)} percent`}>
            {/* route */}
            <div className="absolute inset-x-0 top-[44px] h-1.5 -translate-y-1/2 rounded-full bg-stone-200" />
            <div className="absolute left-0 top-[44px] h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-orange-400 to-orange-600 transition-[width] duration-300 ease-linear" style={{ width: `${pos}%` }} />

            {/* stage nodes */}
            {STEPS.map((s, i) => {
              const done = i < idx || delivered;
              const current = i === idx && !delivered;
              return (
                <div key={s.status} className="absolute top-[44px] -translate-x-1/2 -translate-y-1/2" style={{ left: `${i * 25}%` }}>
                  <span className={`grid h-8 w-8 place-items-center rounded-full border-2 bg-white transition ${done ? "border-green-500 bg-green-500 text-white" : current ? "border-orange-500 text-orange-600" : "border-stone-300 text-stone-300"}`}>
                    {done ? <Check size={15} /> : <s.Icon size={15} />}
                  </span>
                  <span className={`absolute left-1/2 top-9 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold ${done || current ? "text-stone-800" : "text-stone-400"}`}>{s.label}</span>
                </div>
              );
            })}

            {/* rider + beacon */}
            {!delivered && (
              <div className="absolute top-[44px] transition-[left] duration-300 ease-linear" style={{ left: `${pos}%` }}>
                <span className="absolute -left-2.5 -top-2.5 h-5 w-5 animate-ping rounded-full bg-orange-500/50" />
                <span className="rider-bob absolute -top-[46px] left-0 text-3xl drop-shadow-md" aria-hidden>{idx >= 3 ? "🛵" : idx === 2 ? "👨‍🍳" : "🧾"}</span>
              </div>
            )}
            {delivered && <span className="absolute -top-1 right-0 translate-x-1/2 text-3xl" aria-hidden>🏠</span>}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-dashed border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-600">
        <span className="min-w-0">
          <span className="font-bold text-stone-800">{order?.restaurant_name ?? "Restaurant"}</span>
          <span className="mx-1.5 text-orange-500">→</span>
          <Lock size={11} className="mr-1 inline text-green-600" />
          <span title="Delivered only to the address saved on your profile">{order ? order.delivery_address : "Profile-locked address"}</span>
        </span>
        {CANCELLABLE.includes(status) && !final && (
          <button onClick={cancel} className="font-semibold text-red-600 hover:underline">Cancel order</button>
        )}
      </div>
      {error && <p className="bg-red-50 px-4 py-1.5 text-xs text-red-700">{error}</p>}
    </div>
  );
}
