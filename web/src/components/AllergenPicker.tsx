"use client";

import { ALLERGENS, allergenLabel } from "@/lib/api";

export function AllergenPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (a: string) => onChange(value.includes(a) ? value.filter((x) => x !== a) : [...value, a]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {ALLERGENS.map((a) => {
        const on = value.includes(a);
        return (
          <button
            key={a}
            type="button"
            onClick={() => toggle(a)}
            className={`rounded-full border px-2.5 py-1 text-xs capitalize transition ${
              on ? "border-amber-400 bg-amber-100 text-amber-900" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"
            }`}
          >
            {allergenLabel(a)}
          </button>
        );
      })}
    </div>
  );
}
