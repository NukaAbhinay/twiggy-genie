"use client";

import { Plus, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { ALLERGENS, allergenLabel } from "@/lib/api";
import { addCustomAllergens, removeCustomAllergen, setCustomAllergens, useCustomAllergens } from "@/lib/customAllergens";

export function AllergenPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const custom = useCustomAllergens();
  const [draft, setDraft] = useState("");
  const toggle = (a: string) => onChange(value.includes(a) ? value.filter((x) => x !== a) : [...value, a]);

  const addDraft = () => {
    const parts = draft.split(/,|\band\b/i).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    addCustomAllergens(parts);
    setDraft("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {ALLERGENS.map((a) => {
          const on = value.includes(a);
          return (
            <button
              key={a}
              type="button"
              onClick={() => toggle(a)}
              className={`rounded-full border px-2.5 py-1 text-xs capitalize transition ${
                on ? "border-amber-400 bg-amber-100 font-semibold text-amber-900" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"
              }`}
            >
              {allergenLabel(a)}
            </button>
          );
        })}
        {value.length > 1 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-100"
          >
            <X size={12} /> Clear all
          </button>
        )}
      </div>

      {/* Custom Allergens */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-stone-700">
            <ShieldAlert size={13} className="text-[#FC8019]" /> Custom allergens
          </span>
          {custom.length > 1 && (
            <button
              type="button"
              onClick={() => setCustomAllergens([])}
              className="text-[10px] font-bold text-red-600 hover:underline"
            >
              Clear custom
            </button>
          )}
        </div>

        {custom.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {custom.map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-orange-900"
              >
                {c}
                <button type="button" onClick={() => removeCustomAllergen(c)} aria-label={`Remove ${c}`} className="rounded-full p-0.5 hover:bg-orange-200">
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex gap-1.5">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addDraft(); } }}
            placeholder="e.g. mushroom, sesame, garlic"
            className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-[#FC8019]"
          />
          <button
            type="button"
            onClick={addDraft}
            className="inline-flex items-center gap-1 rounded-lg bg-[#FC8019] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-orange-600"
          >
            <Plus size={13} /> Add
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-stone-500">
          Also auto-saved whenever you tell Genie &ldquo;I&rsquo;m allergic to &hellip;&rdquo; and tracked through delivery.
        </p>
      </div>
    </div>
  );
}