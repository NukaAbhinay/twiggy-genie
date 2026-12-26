"use client";

import { useEffect, useState } from "react";

const KEY = "twiggy_custom_allergens_v1";
const EVT = "twiggy:custom-allergens";
const STOP = new Set(["food", "foods", "stuff", "things", "it", "them", "this", "that", "anything", "something", "some", "very", "really", "also", "please", "pls", "too"]);

function normalize(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/\s+/g, " ").trim();
}

export function getCustomAllergens(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const arr = JSON.parse(window.localStorage.getItem(KEY) || "[]");
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string" && x.trim().length >= 2) : [];
  } catch {
    return [];
  }
}

export function setCustomAllergens(list: string[]): string[] {
  const clean = [...new Set(list.map(normalize).filter((x) => x.length >= 2 && x.length <= 28 && !STOP.has(x)))];
  if (typeof window !== "undefined") {
    try { window.localStorage.setItem(KEY, JSON.stringify(clean)); } catch {}
    window.dispatchEvent(new Event(EVT));
  }
  return clean;
}

export function addCustomAllergens(terms: string[]): string[] {
  if (!terms.length) return getCustomAllergens();
  return setCustomAllergens([...getCustomAllergens(), ...terms]);
}

export function removeCustomAllergen(term: string): string[] {
  const t = normalize(term);
  return setCustomAllergens(getCustomAllergens().filter((x) => x !== t));
}

/** Extracts custom allergen mentions from natural English/Hinglish chat text. */
export function extractAllergensFromText(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const patterns = [
    /\ballergic\s+to\s+([a-z][a-z\s,-]{1,40}?)(?:[.!?;]|$|\bso\b|\bplease\b|\bbut\b|\bfor\b|\band\s+i\b)/gi,
    /\b(?:have|got)\s+(?:a|an)?\s*([a-z][a-z\s-]{1,24}?)\s+allerg(?:y|ies)\b/gi,
    /\badd\s+([a-z][a-z\s,-]{1,32}?)\s+to\s+(?:my\s+)?allergens?\b/gi,
    /\b([a-z][a-z\s-]{1,24}?)\s+se\s+allergy\b/gi,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const chunk = m[1] || "";
      for (const piece of chunk.split(/,|\band\b|\bor\b|\&/i)) {
        const clean = normalize(piece).replace(/^(the|my|any|all)\s+/, "").trim();
        if (clean.length >= 2 && clean.length <= 24 && !STOP.has(clean)) found.push(clean);
      }
    }
  }
  return [...new Set(found)];
}

/** Returns the first conflicting custom allergen found in a dish's name or description, or null. */
export function findCustomAllergenConflict(name: string, description: string | null | undefined, customAllergens: string[]): string | null {
  if (!customAllergens.length) return null;
  const hay = `${name} ${description ?? ""}`.toLowerCase();
  for (const raw of customAllergens) {
    const a = normalize(raw);
    if (!a) continue;
    const escaped = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}s?\\b`, "i").test(hay)) return a;
  }
  return null;
}

export function useCustomAllergens(): string[] {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setList(getCustomAllergens());
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return list;
}