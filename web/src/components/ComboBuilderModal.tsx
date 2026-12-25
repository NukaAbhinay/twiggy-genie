"use client";

import { Sparkles, X } from "lucide-react";
import { useState } from "react";

const BUDGETS = [350, 500, 750, 1200] as const;
const PEOPLE = [1, 2, 3] as const;
const VIBES = [
  { id: "spicy", label: "Spicy Feast", emoji: "🌶️", ask: "Go for bold, spicy flavours (spice level 3 or higher where the menu allows)." },
  { id: "mild", label: "Comfort & Mild", emoji: "🍲", ask: "Keep it mild and comforting (spice level 2 or lower)." },
  { id: "dessert", label: "With Dessert", emoji: "🍰", ask: "Make the side a dessert so the meal ends sweet." },
] as const;

/** Compact picker (budget, people, vibe) that turns into one structured prompt for Genie. Safety rules stay server-side. */
export function ComboBuilderModal({ open, onClose, onBuild }: { open: boolean; onClose: () => void; onBuild: (prompt: string) => void }) {
  const [budget, setBudget] = useState<number>(500);
  const [people, setPeople] = useState<number>(2);
  const [vibe, setVibe] = useState<(typeof VIBES)[number]["id"]>("spicy");
  if (!open) return null;

  const chosen = VIBES.find((v) => v.id === vibe)!;
  const build = () => {
    onBuild(
      `Build me a safe meal combo for ${people} ${people === 1 ? "person" : "people"} with a total budget of ₹${budget}. ` +
      `Pick ONE open restaurant and assemble a multi-item meal there: a main for each person plus a side or dessert. ${chosen.ask} ` +
      `The whole cart must not exceed ₹${budget}. Only use dishes that are allowed for my diet and allergens. ` +
      `Add everything to my cart, then call preview_order and show me the full bill, and wait for my yes before placing anything.`,
    );
  };

  const chip = (on: boolean) =>
    `rounded-xl border px-3.5 py-2 text-sm font-bold transition ${on ? "border-orange-500 bg-orange-50 text-orange-700 shadow-sm" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"}`;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Build a meal combo">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="sheet-up relative w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-4 text-white">
          <h2 className="flex items-center gap-2 text-lg font-extrabold"><Sparkles size={18} /> Build a Meal Combo</h2>
          <button onClick={onClose} className="rounded-full bg-white/20 p-1.5 hover:bg-white/30" aria-label="Close"><X size={16} /></button>
        </div>

        <div className="space-y-5 p-5">
          <fieldset>
            <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Budget</legend>
            <div className="flex flex-wrap gap-2">
              {BUDGETS.map((b) => <button key={b} onClick={() => setBudget(b)} aria-pressed={budget === b} className={chip(budget === b)}>₹{b.toLocaleString("en-IN")}</button>)}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">People</legend>
            <div className="flex gap-2">
              {PEOPLE.map((n) => <button key={n} onClick={() => setPeople(n)} aria-pressed={people === n} className={`${chip(people === n)} w-14`}>{n}</button>)}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Vibe</legend>
            <div className="flex flex-wrap gap-2">
              {VIBES.map((v) => <button key={v.id} onClick={() => setVibe(v.id)} aria-pressed={vibe === v.id} className={chip(vibe === v.id)}>{v.emoji} {v.label}</button>)}
            </div>
          </fieldset>

          <button onClick={build} className="w-full rounded-xl bg-orange-500 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600">
            Build Safe Combo
          </button>
          <p className="text-center text-[11px] text-stone-400">Genie picks one open restaurant, respects your diet and allergens, and shows the bill before anything is ordered.</p>
        </div>
      </div>
    </div>
  );
}
