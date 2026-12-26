"use client";

import { ArrowUpRight, Clock, ShieldCheck, Sparkles } from "lucide-react";
import { allergenLabel, type User } from "@/lib/api";
import type { GenieContext } from "@/lib/context";
import { foodPhoto } from "@/lib/foodVisuals";
import { FoodImage } from "./FoodImage";

const greeting = (slot?: string) =>
  slot === "Breakfast" ? "Good morning" : slot === "Lunch" ? "Good afternoon" : slot === "Evening Chai & Snacks" ? "Good evening" : slot === "Dinner" ? "Good evening" : slot === "Late Night" ? "Late-night cravings" : "Hello";

function GenieLampSvg({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path d="M18 4c0 3 2.5 4.2 2.5 6.8 0 1.6-1.1 2.7-2.5 2.7s-2.5-1.1-2.5-2.7C15.5 8.2 18 7 18 4Z" fill="#FDE047" />
      <circle cx="12.5" cy="9.5" r="1.3" fill="#FDBA74" />
      <circle cx="24" cy="8.5" r="1.1" fill="#6EE7B7" />
      <path d="M9 21c0-3.2 3.8-5.5 9-5.5 4.6 0 7.6 1.7 9.8 3.6l3.7-2.1c.9-.5 1.9.4 1.4 1.3l-2.6 4.7c-1.8 3.2-5.6 5-10.3 5-6.1 0-11-3.1-11-7Z" fill="#FC8019" />
      <path d="M9 20.5c-2.6 0-4.2 1.3-4.2 3s1.6 3 4.2 3" stroke="#FDBA74" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="13" y="28.5" width="10" height="2.6" rx="1.3" fill="#F59E0B" />
    </svg>
  );
}

/** Distinctive Twiggy Genie hero: deep charcoal-emerald culinary palette + Genie Agent pointer + 2x2 Bento showcase. */
export function HeroBanner({ user, ctx, onAsk, onCombo }: { user: User; ctx: GenieContext | null; onAsk: (prompt: string) => void; onCombo?: () => void }) {
  const first = user.name?.split(" ")[0];
  const w = ctx?.weather;
  const openAgent = () => window.dispatchEvent(new Event("twiggy:open-agent"));

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F171A] via-[#152421] to-[#1D2D24] p-5 text-white shadow-[0_20px_50px_rgba(15,23,26,0.32)] ring-1 ring-white/10 sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full bg-[#FC8019]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl" />

      <div className="relative z-10 grid items-center gap-6 md:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {w && (
              <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15 backdrop-blur">
                <span className="text-base leading-none">{w.emoji}</span>
                {w.temp_c !== null ? `${Math.round(w.temp_c)}\u00B0C, ${w.condition}` : "Weather unavailable"}
                {ctx?.city && <span className="font-normal text-white/70">&middot; {ctx.city}</span>}
              </span>
            )}
            {ctx && (
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15 backdrop-blur">
                <Clock size={12} className="text-amber-300" /> {ctx.day}, {ctx.time_label} IST &middot; {ctx.slot}
              </span>
            )}
          </div>

          <h1 className="mt-4 text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl">
            {greeting(ctx?.slot)}{first ? `, ${first}` : ""}.<br />
            <span className="bg-gradient-to-r from-amber-200 via-[#FFB56B] to-[#FC8019] bg-clip-text text-transparent">What&rsquo;s on your mind?</span>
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

        {/* Right column: Genie pointer card aimed at top-right Agent Mode + 2x2 Bento Showcase */}
        <div className="hidden flex-col gap-2.5 md:flex">
          <button
            type="button"
            onClick={openAgent}
            className="group flex items-center justify-between gap-2 rounded-2xl border border-amber-300/30 bg-gradient-to-r from-[#FC8019]/20 via-amber-400/10 to-emerald-400/15 px-3.5 py-2 text-left backdrop-blur-md transition hover:border-amber-300/60 hover:bg-[#FC8019]/25"
          >
            <span className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-amber-300/30">
                <GenieLampSvg className="h-6 w-6" />
              </span>
              <span className="leading-tight">
                <span className="block text-xs font-extrabold text-amber-200">Try Genie Voice Mode</span>
                <span className="block text-[10px] text-stone-300">Hands-free Hinglish &amp; English ordering</span>
              </span>
            </span>
            <span className="flex items-center gap-0.5 rounded-full bg-[#FC8019] px-2.5 py-1 text-[10px] font-extrabold text-white shadow transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
              Speak <ArrowUpRight size={12} />
            </span>
          </button>

          <div className="grid h-48 grid-cols-2 grid-rows-2 gap-2.5">
            <div className="relative row-span-2 overflow-hidden rounded-2xl ring-1 ring-white/15 shadow-xl">
              <FoodImage src={foodPhoto("Biryani", "hero-biryani", 480)} cuisine="Biryani" className="h-full w-full" emojiClass="text-5xl" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-2.5">
                <span className="rounded-full bg-[#FC8019] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">Trending</span>
                <p className="mt-0.5 text-xs font-bold text-white">Hyderabadi &amp; North Indian</p>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl ring-1 ring-white/15 shadow-xl">
              <FoodImage src={foodPhoto("Street Food", "hero-street", 480)} cuisine="Street Food" className="h-full w-full" emojiClass="text-4xl" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 py-1.5">
                <p className="text-[11px] font-bold text-white">Quick Bites &amp; Combos</p>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-emerald-400/25 bg-white/[0.06] p-2.5 backdrop-blur-md">
              <div className="flex items-center justify-between">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300">
                  <ShieldCheck size={14} />
                </span>
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> LIVE
                </span>
              </div>
              <div className="leading-tight">
                <p className="text-xs font-extrabold text-white">MCP Guardrails</p>
                <p className="mt-0.5 truncate text-[11px] text-emerald-200/90">
                  {user.diet} &middot; {user.allergens.length ? `${user.allergens.length} allergen shield${user.allergens.length > 1 ? "s" : ""}` : "Allergen-ready"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}