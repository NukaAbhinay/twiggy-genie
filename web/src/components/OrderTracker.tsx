"use client";

import {
  BellRing, Bike, Check, ChefHat, ClipboardCheck, Lock, MapPin,
  PackageCheck, Phone, Receipt, ShieldCheck, Star, Store, XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, API_URL, type OrderView } from "@/lib/api";

const STEPS = [
  { status: "PLACED", label: "Placed", Icon: Receipt, at: 0 },
  { status: "ACCEPTED", label: "Accepted", Icon: ClipboardCheck, at: 15 },
  { status: "PREPARING", label: "Preparing", Icon: ChefHat, at: 35 },
  { status: "OUT_FOR_DELIVERY", label: "On the way", Icon: Bike, at: 60 },
  { status: "DELIVERED", label: "Delivered", Icon: PackageCheck, at: 90 },
] as const;

const TOTAL_SECONDS = 90;
const HEADLINE: Record<string, string> = {
  PLACED: "Order received by restaurant",
  ACCEPTED: "Restaurant confirmed & assigned rider",
  PREPARING: "Chef is preparing your meal",
  OUT_FOR_DELIVERY: "Delivery partner is on the way",
  DELIVERED: "Order delivered! Enjoy your meal",
  CANCELLED: "Order cancelled",
};
const CANCELLABLE = ["PLACED", "ACCEPTED", "PREPARING"];

const PARTNERS = [
  { name: "Rohan Sharma", rating: "4.9", trips: "1,420", plate: "KA-01-EQ-4821", initials: "RS" },
  { name: "Karthik Nair", rating: "4.8", trips: "980", plate: "MH-02-DZ-7190", initials: "KN" },
  { name: "Arjun Verma", rating: "4.9", trips: "2,110", plate: "TS-09-FL-3304", initials: "AV" },
  { name: "Vikram Patel", rating: "4.8", trips: "1,150", plate: "DL-03-CX-6042", initials: "VP" },
];

const RATING_TAGS = ["Hot & fresh", "Fast delivery", "Great packaging", "Polite rider"];

function partnerFor(orderId: string) {
  let h = 0;
  for (let i = 0; i < orderId.length; i++) h = (h * 31 + orderId.charCodeAt(i)) >>> 0;
  return PARTNERS[h % PARTNERS.length];
}

const stageAt = (sec: number) =>
  STEPS.reduce((cur, s) => (sec >= s.at ? s.status : cur), "PLACED" as (typeof STEPS)[number]["status"]);

function progressAt(sec: number): number {
  if (sec <= 0) return 0;
  if (sec >= TOTAL_SECONDS) return 100;
  for (let i = 0; i < STEPS.length - 1; i++) {
    const a = STEPS[i].at, b = STEPS[i + 1].at;
    if (sec < b) return (i + (sec - a) / (b - a)) * 25;
  }
  return 100;
}

/** Quadratic Bezier point from P0(44,96) -> P1(180,14) -> P2(316,88) for t in [0,1]. */
function routePoint(pct: number): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, pct / 100));
  const u = 1 - t;
  return {
    x: u * u * 44 + 2 * u * t * 180 + t * t * 316,
    y: u * u * 96 + 2 * u * t * 14 + t * t * 88,
  };
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.ceil(sec % 60))).padStart(2, "0")}`;

function playArrivalChime() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.38);
    });
  } catch {
    // Ignore autoplay blocks
  }
}

/** G3 Live Delivery Radar: stylized route map, delivery partner card, arrival notification, and 5-star rating. */
export function OrderTracker({ orderId, token, onChange }: { orderId: string; token: string; onChange?: () => void }) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const [callNotice, setCallNotice] = useState(false);
  const [showArrivalBanner, setShowArrivalBanner] = useState(false);

  // Post-delivery rating persisted per orderId in localStorage
  const ratingKey = `twiggy_rating_${orderId}`;
  const [stars, setStars] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [rated, setRated] = useState<number | null>(null);

  const base = useRef<{ elapsed: number; at: number }>({ elapsed: 0, at: performance.now() });
  const prevDelivered = useRef(false);
  const partner = useMemo(() => partnerFor(orderId), [orderId]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ratingKey);
      if (saved) setRated(Number(saved));
    } catch { }
  }, [ratingKey]);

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

  // Trigger arrival notification + chime on transition to DELIVERED
  useEffect(() => {
    if (delivered && !prevDelivered.current) {
      prevDelivered.current = true;
      setShowArrivalBanner(true);
      playArrivalChime();
    }
  }, [delivered]);

  const riderPt = routePoint(pos);
  const distKm = Math.max(0, (3.2 * (1 - pos / 100))).toFixed(1);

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

  function submitRating() {
    if (!stars) return;
    setRated(stars);
    try { window.localStorage.setItem(ratingKey, String(stars)); } catch { }
  }

  const toggleTag = (t: string) =>
    setSelectedTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const riderLine =
    status === "DELIVERED" ? "Delivered safely to your doorstep"
      : status === "OUT_FOR_DELIVERY" ? `Picked up order \u00B7 ${distKm} km away`
        : status === "PREPARING" ? "Waiting at restaurant for pickup"
          : "Assigned & heading to restaurant";

  return (
    <div className="my-3 max-w-xl overflow-hidden rounded-2xl bg-white shadow-[0_10px_34px_rgba(28,28,28,0.12)] ring-1 ring-stone-200">
      {/* Header */}
      <div className="flex items-center justify-between bg-gradient-to-r from-[#1c1c1c] to-[#3a1d0a] px-4 py-2.5 text-white">
        <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.18em]">
          <MapPin size={13} className="text-orange-400" /> Live Delivery Radar
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white/85">
          {live && !final && (
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
            </span>
          )}
          {cancelled ? "Cancelled" : delivered ? "Delivered" : live ? "LIVE" : "Offline"} {"\u00B7"} {orderId}
        </span>
      </div>

      {/* Arrival notification banner */}
      {showArrivalBanner && delivered && (
        <div className="flex items-center justify-between gap-2 bg-green-600 px-4 py-2.5 text-white">
          <span className="flex items-center gap-2 text-xs font-extrabold">
            <BellRing size={15} className="shrink-0" />
            Your order has arrived at {order?.delivery_address ?? "your doorstep"}!
          </span>
          <button onClick={() => setShowArrivalBanner(false)} className="text-[11px] font-semibold text-white/85 underline hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Headline + countdown */}
      <div className="px-4 pt-3.5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className={`text-base font-extrabold leading-tight ${cancelled ? "text-red-600" : delivered ? "text-green-700" : "text-stone-900"}`}>
              {HEADLINE[status] ?? status}
            </p>
            {order && (
              <p className="mt-0.5 text-xs text-stone-500">
                Quoted ETA {order.eta_minutes} mins {"\u00B7"} live demo delivers in {TOTAL_SECONDS}s
              </p>
            )}
          </div>
          {!cancelled && (
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">{delivered ? "Arrived" : "Arriving in"}</p>
              <p className={`font-mono text-2xl font-extrabold tabular-nums ${delivered ? "text-green-600" : "text-orange-600"}`}>
                {delivered ? "0:00" : mmss(remaining)}
              </p>
            </div>
          )}
        </div>

        {/* Live SVG City Route Map */}
        {!cancelled && (
          <div className="relative mt-3 overflow-hidden rounded-xl border border-stone-200 bg-[#0f172a]">
            <svg viewBox="0 0 360 124" className="block h-32 w-full" aria-label="Live delivery route map">
              {/* Stylized city blocks & parks */}
              <rect x="0" y="0" width="360" height="124" fill="#131c31" />
              <rect x="16" y="14" width="66" height="36" rx="6" fill="#1b2742" />
              <rect x="98" y="12" width="74" height="32" rx="6" fill="#183034" />
              <rect x="188" y="14" width="68" height="36" rx="6" fill="#1b2742" />
              <rect x="272" y="12" width="72" height="34" rx="6" fill="#183034" />
              <rect x="18" y="68" width="76" height="40" rx="6" fill="#1b2742" />
              <rect x="112" y="64" width="124" height="44" rx="6" fill="#1b2742" />
              <rect x="252" y="66" width="90" height="42" rx="6" fill="#1b2742" />

              {/* Road grid */}
              <path d="M0 56 H360 M90 0 V124 M180 0 V124 M262 0 V124" stroke="#263554" strokeWidth="3" />

              {/* Full route dashed track */}
              <path d="M 44 96 Q 180 14 316 88" fill="none" stroke="#475569" strokeWidth="4" strokeDasharray="6 6" strokeLinecap="round" />

              {/* Completed route glow */}
              <path
                d="M 44 96 Q 180 14 316 88"
                fill="none"
                stroke={delivered ? "#22c55e" : "#FC8019"}
                strokeWidth="4.5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="100"
                strokeDashoffset={100 - pos}
              />

              {/* Restaurant pin */}
              <circle cx="44" cy="96" r="10" fill="#1e293b" stroke="#FC8019" strokeWidth="2.5" />
              <text x="44" y="100" textAnchor="middle" fill="#fdba74" fontSize="9" fontWeight="800">R</text>

              {/* Home pin */}
              <circle cx="316" cy="88" r="10" fill={delivered ? "#16a34a" : "#1e293b"} stroke="#22c55e" strokeWidth="2.5" />
              <text x="316" y="92" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800">H</text>

              {/* Moving rider marker */}
              <g transform={`translate(${riderPt.x}, ${riderPt.y})`}>
                {!delivered && <circle r="14" fill="#FC8019" opacity="0.28" />}
                <circle r="8.5" fill={delivered ? "#22c55e" : "#FC8019"} stroke="#ffffff" strokeWidth="2" />
              </g>
            </svg>

            <div className="pointer-events-none absolute left-2.5 top-2 flex items-center gap-1.5 rounded-full bg-slate-900/85 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur">
              <Store size={11} className="text-orange-400" />
              <span className="max-w-[140px] truncate">{order?.restaurant_name ?? "Restaurant"}</span>
            </div>
            <div className="pointer-events-none absolute right-2.5 top-2 rounded-full bg-slate-900/85 px-2.5 py-1 text-[10px] font-bold text-emerald-300 backdrop-blur">
              {delivered ? "At your door" : `${distKm} km away`}
            </div>
          </div>
        )}

        {/* 5-Stage Progress Stepper */}
        {cancelled ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-3 text-sm text-red-700">
            <XCircle size={18} /> This order was cancelled and tracking stopped.
          </div>
        ) : (
          <div className="relative mx-5 mb-7 mt-4 h-12" aria-label={`Delivery progress ${Math.round(pos)} percent`}>
            <div className="absolute inset-x-0 top-4 h-1.5 -translate-y-1/2 rounded-full bg-stone-200" />
            <div className="absolute left-0 top-4 h-1.5 -translate-y-1/2 rounded-full bg-[#FC8019] transition-[width] duration-300 ease-linear" style={{ width: `${pos}%` }} />
            {STEPS.map((s, i) => {
              const done = i < idx || delivered;
              const current = i === idx && !delivered;
              return (
                <div key={s.status} className="absolute top-4 -translate-x-1/2 -translate-y-1/2" style={{ left: `${i * 25}%` }}>
                  <span className={`grid h-7 w-7 place-items-center rounded-full border-2 bg-white transition ${done ? "border-green-500 bg-green-500 text-white" : current ? "border-orange-500 text-orange-600" : "border-stone-300 text-stone-300"}`}>
                    {done ? <Check size={13} /> : <s.Icon size={13} />}
                  </span>
                  <span className={`absolute left-1/2 top-8 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold ${done || current ? "text-stone-800" : "text-stone-400"}`}>
                    {s.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Delivery Partner Card (shown from ACCEPTED onward) */}
        {!cancelled && idx >= 1 && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange-100 text-xs font-extrabold text-orange-700 ring-2 ring-white">
                {partner.initials}
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900">
                  <span className="truncate">{partner.name}</span>
                  <span className="inline-flex items-center gap-0.5 rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-800">
                    <Star size={9} className="fill-green-700 text-green-700" /> {partner.rating}
                  </span>
                  <ShieldCheck size={12} className="shrink-0 text-blue-600" />
                </p>
                <p className="truncate text-[11px] text-stone-500">{riderLine} {"\u00B7"} {partner.plate}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setCallNotice(true); setTimeout(() => setCallNotice(false), 2600); }}
              className="flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-stone-700 shadow-sm hover:border-orange-300 hover:text-orange-600"
            >
              <Phone size={12} /> Call
            </button>
          </div>
        )}
        {callNotice && (
          <p className="mb-2 rounded-lg bg-blue-50 px-3 py-1.5 text-[11px] font-medium text-blue-800">
            Demo mode: masked rider hotline connected for {partner.name} ({partner.plate}).
          </p>
        )}

        {/* Post-Delivery 5-Star Rating Widget */}
        {delivered && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
            {rated ? (
              <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                <span className="flex items-center gap-1.5">
                  <Star size={14} className="fill-amber-500 text-amber-500" />
                  Thanks for rating your order {rated}/5!
                </span>
                <span className="text-[11px] font-medium text-amber-700">Feedback saved</span>
              </div>
            ) : (
              <div>
                <p className="text-xs font-extrabold text-stone-900">Rate your meal &amp; delivery</p>
                <div className="mt-1.5 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setStars(n)}
                      aria-label={`Rate ${n} stars`}
                      className="rounded p-0.5 transition hover:scale-110"
                    >
                      <Star size={20} className={n <= stars ? "fill-amber-400 text-amber-500" : "text-stone-300"} />
                    </button>
                  ))}
                  {stars > 0 && <span className="ml-2 text-xs font-bold text-amber-800">{stars}/5</span>}
                </div>
                {stars > 0 && (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {RATING_TAGS.map((tag) => {
                        const on = selectedTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${on ? "bg-[#FC8019] text-white" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:ring-orange-300"}`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={submitRating}
                      className="mt-2.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800"
                    >
                      Submit rating
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-dashed border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-600">
        <span className="min-w-0">
          <span className="font-bold text-stone-800">{order?.restaurant_name ?? "Restaurant"}</span>
          <span className="mx-1.5 text-orange-500">{"\u2192"}</span>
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