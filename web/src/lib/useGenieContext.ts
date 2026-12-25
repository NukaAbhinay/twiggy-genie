"use client";

import { useEffect, useState } from "react";
import type { User } from "./api";
import type { GenieContext } from "./context";

const REFRESH_MS = 10 * 60 * 1000;

/** Live IST meal slot + Open-Meteo weather (via /api/context) for the user's city. Refreshes every 10 minutes. */
export function useGenieContext(user: User): GenieContext | null {
  const [ctx, setCtx] = useState<GenieContext | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const q = new URLSearchParams({ city: user.city ?? "" });
      if (user.lat != null && user.lng != null) q.set("latlng", `${user.lat},${user.lng}`);
      try {
        const res = await fetch(`/api/context?${q}`);
        if (res.ok && alive) setCtx(await res.json());
      } catch { /* keep the previous value */ }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(t); };
  }, [user.city, user.lat, user.lng]);

  return ctx;
}
