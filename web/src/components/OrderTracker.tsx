"use client";

import { Bike, Check, ChefHat, ClipboardCheck, PackageCheck, Receipt, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { api, API_URL, type OrderView } from "@/lib/api";

const STEPS = [
  { status: "PLACED", label: "Placed", Icon: Receipt },
  { status: "ACCEPTED", label: "Accepted", Icon: ClipboardCheck },
  { status: "PREPARING", label: "Preparing", Icon: ChefHat },
  { status: "OUT_FOR_DELIVERY", label: "On the way", Icon: Bike },
  { status: "DELIVERED", label: "Delivered", Icon: PackageCheck },
] as const;

const CANCELLABLE = ["PLACED", "ACCEPTED", "PREPARING"];

/** G3: live order stepper fed by the server's SSE stream (EventSource cannot set headers, so ?token=). */
export function OrderTracker({ orderId, token, onChange }: { orderId: string; token: string; onChange?: () => void }) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(`${API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener("status", (e) => {
      setOrder(JSON.parse((e as MessageEvent).data));
      onChange?.();
    });
    es.addEventListener("end", () => { es.close(); setLive(false); });
    es.onerror = () => { if (es.readyState === EventSource.CLOSED) setLive(false); };
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, token]);

  async function cancel() {
    setError(null);
    try {
      setOrder(await api<OrderView>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { token, method: "POST" }));
      onChange?.();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const status = order?.status ?? "PLACED";
  const idx = STEPS.findIndex((s) => s.status === status);
  const cancelled = status === "CANCELLED";

  return (
    <div className="my-2 rounded-xl border border-stone-200 bg-white p-3 shadow-sm">
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="font-semibold">Order {orderId}</span>
        <span className="flex items-center gap-1.5 text-xs text-stone-500">
          {live && !cancelled && status !== "DELIVERED" && <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" />}
          {cancelled ? "Cancelled" : status === "DELIVERED" ? "Delivered" : live ? "Live" : "Offline"}
        </span>
      </div>

      {cancelled ? (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"><XCircle size={16} /> This order was cancelled.</div>
      ) : (
        <ol className="flex items-start justify-between">
          {STEPS.map((s, i) => {
            const done = i < idx || status === "DELIVERED";
            const current = i === idx && status !== "DELIVERED";
            return (
              <li key={s.status} className="flex flex-1 flex-col items-center gap-1 text-center">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
                    done ? "border-green-500 bg-green-500 text-white" : current ? "animate-pulse border-orange-500 bg-orange-50 text-orange-600" : "border-stone-200 text-stone-300"
                  }`}
                >
                  {done ? <Check size={15} /> : <s.Icon size={15} />}
                </span>
                <span className={`text-[10px] leading-tight ${done || current ? "font-medium text-stone-800" : "text-stone-400"}`}>{s.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {order && (
        <p className="mt-3 text-xs text-stone-500">
          {order.restaurant_name} · ₹{order.total_inr} · to {order.delivery_address}
        </p>
      )}
      {error && <p className="mt-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
      {CANCELLABLE.includes(status) && (
        <button onClick={cancel} className="mt-2 text-xs font-medium text-red-600 hover:underline">Cancel order</button>
      )}
    </div>
  );
}
