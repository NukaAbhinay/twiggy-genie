"use client";

import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import type { User } from "@/lib/api";
import type { GenieContext } from "@/lib/context";

const REFRESH_MS = 10 * 60 * 1000;

/** Weather + IST meal-slot strip with 3 contextual suggestion chips. Renders nothing if the API is down. */
export function ContextBanner({ user, onPick, disabled }: { user: User; onPick: (prompt: string) => void; disabled?: boolean }) {
  const [ctx, setCtx] = useState<GenieContext | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const q = new URLSearchParams({ city: user.city ?? "" });
      if (user.lat != null && user.lng != null) q.set("latlng", `${user.lat},${user.lng}`);
      try {
        const res = await fetch(`/api/context?${q}`);
        if (res.ok && alive) setCtx(await res.json());
      } catch { /* keep the previous banner */ }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(t); };
  }, [user.city, user.lat, user.lng]);

  if (!ctx) return null;
  const w = ctx.weather;
  return (
    <div className="border-b border-orange-100 bg-gradient-to-r from-orange-50 to-amber-50 px-4 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
        <span className="flex items-center gap-1 font-medium text-stone-800">
          <span className="text-base leading-none">{w.emoji}</span>
          {w.temp_c !== null ? `${Math.round(w.temp_c)}°C, ${w.condition}` : "Weather unavailable"}
          {ctx.city && <span className="font-normal text-stone-500">in {ctx.city}</span>}
        </span>
        <span className="flex items-center gap-1"><Clock size={12} /> {ctx.day}, {ctx.time_label} IST</span>
        <span className="rounded-full bg-orange-100 px-2 py-0.5 font-medium text-orange-800">{ctx.slot}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {ctx.suggestions.map((s) => (
          <button
            key={s.label} disabled={disabled} onClick={() => onPick(s.prompt)} title={s.prompt}
            className="rounded-full border border-orange-200 bg-white px-2.5 py-1 text-xs text-stone-700 transition hover:border-orange-400 hover:bg-orange-50 disabled:opacity-50"
          >
            {s.emoji} {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
