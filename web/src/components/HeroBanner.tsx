"use client";

import { Clock, ShieldCheck, Sparkles } from "lucide-react";
import { allergenLabel, type User } from "@/lib/api";
import type { GenieContext } from "@/lib/context";
import { foodPhoto } from "@/lib/foodVisuals";
import { FoodImage } from "./FoodImage";

const greeting = (slot?: string) =>
  slot === "Breakfast" ? "Good morning" : slot === "Lunch" ? "Good afternoon" : slot === "Evening Chai & Snacks" ? "Good evening" : slot === "Dinner" ? "Good evening" : slot === "Late Night" ? "Late-night cravings" : "Hello";

/** Distinctive Twiggy Genie hero: deep charcoal-emerald culinary palette with warm saffron glow and balanced 2-column layout. */
export function HeroBanner({ user, ctx, onAsk, onCombo }: { user: User; ctx: GenieContext | null; onAsk: (prompt: string) => void; onCombo?: () => void }) {
  const first = user.name?.split(" ")[0];
  const w = ctx?.weather;
  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F171A] via-[#152421] to-[#1D2D24] p-5 text-white shadow-[0_20px_50px_rgba(15,23,26,0.32)] ring-1 ring-white/10 sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full bg-[#FC8019]/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl" />

      <div className="relative z-10 grid items-center gap-6 md:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {w && (
              <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15 backdrop-blur">
                <span className="text-base leading-none">{w.emoji}</span>
                {w.temp_c !== null ? `${Math.round(w.temp_c)}\u00B0C, ${w.condition}` : "Weather unavailable"}
                {ctx?.city && <span className="font-normal text-white/70">\u00B7 {ctx.city}</span>}
              </span>
            )}
            {ctx && (
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15 backdrop-blur">
                <Clock size={12} className="text-amber-300" /> {ctx.day}, {ctx.time_label} IST \u00B7 {ctx.slot}
              </span>
            )}
          </div>

          <h1 className="mt-4 text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl">
            {greeting(ctx?.slot)}{first ? `, ${first}` : ""}.<br />
            <span className="bg-gradient-to-r from-amber-200 via-[#FFB56B] to-[#FC8019] bg-clip-text text-transparent">What{"\u2019"}s on your mind?</span>
          </h1>
          <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-stone-300">
            Everything here is filtered for a <strong className="text-white">{user.diet}</strong> diet
            {user.allergens.length ? ` with no ${user.allergens.map(allergenLabel).join(", ")}` : ""}. Genie verifies every item in code, not just a prompt.
          </p>

          {onCombo && (
            <button onClick={onCombo} className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#FC8019] px-4 py-2 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:-translate-y-0.5 hover:bg-orange-500">
              <Sparkles size={15} /> Build a Meal Combo
            </button>
          )}

          {ctx && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {ctx.suggestions.map((s) => (
                <button
                  key={s.label} onClick={() => onAsk(s.prompt)}
                  className="flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-sm font-bold text-stone-900 shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-amber-50"
                >
                  <span className="text-base">{s.emoji}</span> {s.label}
                </button>
              ))}
              <span className="hidden items-center gap-1 text-xs text-stone-400 sm:flex"><Sparkles size={12} className="text-amber-300" /> tap to ask Genie</span>
            </div>
          )}
        </div>

        {/* Right-anchored balanced culinary collage + live guardrail badge (zero dead space at all desktop widths) */}
        <div className="relative hidden h-60 w-full items-center justify-end md:flex">
          <div className="relative h-56 w-72 lg:w-80">
            <FoodImage src={foodPhoto("Biryani", "hero-biryani", 480)} cuisine="Biryani" className="absolute left-0 top-0 h-36 w-36 -rotate-6 rounded-full border-4 border-white/90 shadow-2xl" emojiClass="text-5xl" />
            <FoodImage src={foodPhoto("Desserts", "hero-dessert", 480)} cuisine="Desserts" className="absolute right-0 top-6 h-32 w-32 rotate-6 rounded-full border-4 border-white/90 shadow-2xl" emojiClass="text-4xl" />
            <FoodImage src={foodPhoto("Street Food", "hero-street", 480)} cuisine="Street Food" className="absolute bottom-0 left-24 h-24 w-24 rotate-3 rounded-full border-4 border-white/90 shadow-2xl" emojiClass="text-4xl" />
            <div className="absolute -bottom-1 right-0 flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-[#0F171A]/85 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
              <span className="grid h-7 w-7 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <ShieldCheck size={16} />
              </span>
              <div className="leading-tight">
                <p className="font-extrabold text-white">MCP Guardrails Live</p>
                <p className="text-[10px] text-emerald-300">
                  {user.diet} \u00B7 {user.allergens.length ? `${user.allergens.length} allergen shield${user.allergens.length > 1 ? "s" : ""}` : "Allergen-ready"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}