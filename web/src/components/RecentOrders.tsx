"use client";

import { History } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type OrderView } from "@/lib/api";

const TONE: Record<string, string> = {
  DELIVERED: "bg-green-100 text-green-800",
  CANCELLED: "bg-red-100 text-red-700",
};

export function RecentOrders({ token, refreshKey }: { token: string; refreshKey: number }) {
  const [orders, setOrders] = useState<OrderView[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => api<OrderView[]>("/api/orders", { token }).then((o) => alive && setOrders(o)).catch(() => {});
    void load();
    return () => { alive = false; };
  }, [token, refreshKey]);

  // Keep in-flight orders fresh even when the chat is idle.
  const inFlight = orders.some((o) => !o.is_final);
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => api<OrderView[]>("/api/orders", { token }).then(setOrders).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [inFlight, token]);

  return (
    <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="border-b border-stone-100 px-4 py-2.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><History size={15} className="text-orange-500" /> Recent orders</h3>
      </div>
      {orders.length === 0 ? (
        <p className="px-4 py-5 text-center text-sm text-stone-400">No orders yet.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {orders.slice(0, 5).map((o) => (
            <li key={o.order_id} className="px-4 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{o.restaurant_name}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${TONE[o.status] ?? "bg-orange-100 text-orange-800"}`}>
                  {o.status.replaceAll("_", " ")}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-stone-500">{o.items.map((i) => `${i.qty}x ${i.name}`).join(", ")}</p>
              <p className="text-xs text-stone-400">{o.order_id} · ₹{o.total_inr}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
