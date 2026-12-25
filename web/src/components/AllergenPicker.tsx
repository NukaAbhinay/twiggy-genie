import { X } from "lucide-react";
import { ALLERGENS, allergenLabel } from "@/lib/api";

export function AllergenPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (a: string) => onChange(value.includes(a) ? value.filter((x) => x !== a) : [...value, a]);
  return (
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
  );
}