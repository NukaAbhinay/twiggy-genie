"use client";

import { useEffect, useRef, useState } from "react";
import { cuisineVisual } from "@/lib/foodVisuals";

/**
 * Food photo that can never look broken: a culinary gradient with a big emoji sits underneath and shows
 * while the photo loads or if it fails (onError). Children render on top (ribbons, overlays, buttons).
 */
export function FoodImage({ src, cuisine, alt = "", className = "", emojiClass = "text-4xl", children }: {
  src: string; cuisine?: string | null; alt?: string; className?: string; emojiClass?: string; children?: React.ReactNode;
}) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const img = useRef<HTMLImageElement>(null);
  const v = cuisineVisual(cuisine);

  useEffect(() => { setState("loading"); }, [src]);
  useEffect(() => { // cached images can finish before React attaches onLoad
    if (img.current?.complete && img.current.naturalWidth > 0) setState("ok");
  }, [src]);

  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: v.gradient }}>
      {state !== "ok" && (
        <span className={`absolute inset-0 flex select-none items-center justify-center opacity-90 ${emojiClass}`} aria-hidden>{v.emoji}</span>
      )}
      {state !== "error" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img} src={src} alt={alt} loading="lazy" decoding="async"
          onLoad={() => setState("ok")} onError={() => setState("error")}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${state === "ok" ? "opacity-100" : "opacity-0"}`}
        />
      )}
      {children}
    </div>
  );
}
