"use client";

import { Clock, Sparkles } from "lucide-react";
import { allergenLabel, type User } from "@/lib/api";
import type { GenieContext } from "@/lib/context";
import { foodPhoto } from "@/lib/foodVisuals";
import { FoodImage } from "./FoodImage";

const greeting = (slot?: string) =>
  slot === "Breakfast" ? "Good morning" : slot === "Lunch" ? "Good afternoon" : slot === "Evening Chai & Snacks" ? "Good evening" : slot === "Dinner" ? "Good evening" : slot === "Late Night" ? "Late-night cravings" : "Hello";

/** Swiggy-style hero: live IST time + weather over a dark-orange culinary gradient, with 3 instant craving pills. */
export function HeroBanner({ user, ctx, onAsk, onCombo }: { user: User; ctx: GenieContext | null; onAsk: (prompt: string) => void; onCombo?: () => void }) {
  const first = user.name?.split(" ")[0];
  const w = ctx?.weather;
  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#5b1d07] via-[#c2410c] to-[#fc8019] p-5 text-white shadow-[0_18px_44px_rgba(194,65,12,0.35)] sm:p-7 md:pr-[19rem] lg:pr-7 xl:pr-[22rem]">
      <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-amber-300/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-black/25 blur-3xl" />

      <div className="relative z-10 max-w-xl">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          {w && (
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 backdrop-blur">
              <span className="text-base leading-none">{w.emoji}</span>
              {w.temp_c !== null ? `${Math.round(w.temp_c)}°C, ${w.condition}` : "Weather unavailable"}
              {ctx?.city && <span className="font-normal text-white/75">· {ctx.city}</span>}
            </span>
          )}
          {ctx && (
            <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 backdrop-blur">
              <Clock size={12} /> {ctx.day}, {ctx.time_label} IST · {ctx.slot}
            </span>
          )}
        </div>

        <h1 className="mt-4 text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl">
          {greeting(ctx?.slot)}{first ? `, ${first}` : ""}.<br />
          <span className="text-amber-200">What’s on your mind?</span>
        </h1>
        <p className="mt-2 text-sm text-white/85">
          Everything here is safe for a {user.diet} diet{user.allergens.length ? ` with no ${user.allergens.map(allergenLabel).join(", ")}` : ""}. Genie checks it in code, not just in a prompt.
        </p>

        {onCombo && (
          <button onClick={onCombo} className="mt-5 flex items-center gap-2 rounded-full border border-white/40 bg-black/30 px-4 py-2 text-sm font-extrabold text-white shadow-lg backdrop-blur transition hover:-translate-y-0.5 hover:bg-black/45">
            <Sparkles size={15} className="text-amber-300" /> ✨ Build a Meal Combo
          </button>
        )}

        {ctx && (
          <div className="mt-3 flex flex-wrap gap-2">
            {ctx.suggestions.map((s) => (
              <button
                key={s.label} onClick={() => onAsk(s.prompt)}
                className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-sm font-bold text-orange-700 shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-amber-50"
              >
                <span className="text-base">{s.emoji}</span> {s.label}
              </button>
            ))}
            <span className="hidden items-center gap-1 text-xs text-white/70 sm:flex"><Sparkles size={12} /> tap to ask Genie</span>
          </div>
        )}
      </div>

      {/* appetizing collage */}
      <div className="pointer-events-none absolute right-5 top-1/2 hidden h-60 w-64 -translate-y-1/2 md:block lg:hidden xl:right-8 xl:block xl:w-72">
        <FoodImage src={foodPhoto("Biryani", "hero-biryani", 480)} cuisine="Biryani" className="absolute left-0 top-1 h-36 w-36 -rotate-6 rounded-full border-4 border-white/90 shadow-2xl" emojiClass="text-5xl" />
        <FoodImage src={foodPhoto("Desserts", "hero-dessert", 480)} cuisine="Desserts" className="absolute right-0 top-10 h-28 w-28 rotate-6 rounded-full border-4 border-white/90 shadow-2xl" emojiClass="text-4xl" />
        <FoodImage src={foodPhoto("Street Food", "hero-street", 480)} cuisine="Street Food" className="absolute bottom-1 left-20 h-24 w-24 rotate-3 rounded-full border-4 border-white/90 shadow-2xl" emojiClass="text-4xl" />
      </div>
    </section>
  );
}
