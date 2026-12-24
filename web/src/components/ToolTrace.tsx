"use client";

import { AlertTriangle, Check, ChevronRight, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { badgesFor, type Badge } from "@/lib/guardrail";

export function GuardrailBadge({ badge }: { badge: Badge }) {
  const amber = badge.tone === "amber";
  const Icon = amber ? ShieldAlert : ShieldCheck;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        amber ? "border-amber-300 bg-amber-50 text-amber-800" : "border-green-300 bg-green-50 text-green-800"
      }`}
    >
      <Icon size={12} /> <span aria-hidden>🛡️</span> {badge.label}
    </span>
  );
}

const summarize = (input: any): string => {
  if (!input || typeof input !== "object") return "";
  return Object.entries(input)
    .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(", ")
    .slice(0, 80);
};

const pretty = (v: unknown) => {
  const s = JSON.stringify(v, null, 2) ?? "";
  return s.length > 1800 ? `${s.slice(0, 1800)}\n... (truncated)` : s;
};

export function ToolTrace({ name, state, input, output, errorText }: {
  name: string; state: string; input: unknown; output: any; errorText?: string;
}) {
  const [open, setOpen] = useState(false);
  const running = state === "input-streaming" || state === "input-available";
  const failed = state === "output-error" || (state === "output-available" && output?.ok === false);
  const badges = badgesFor(name, output);
  const blocked = badges.some((b) => b.tone === "amber") && output?.ok === false;

  return (
    <div className="my-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition ${
            blocked ? "border-amber-200 bg-amber-50" : failed ? "border-red-200 bg-red-50" : "border-stone-200 bg-white hover:bg-stone-50"
          }`}
        >
          <ChevronRight size={12} className={`shrink-0 transition ${open ? "rotate-90" : ""}`} />
          {running ? <Loader2 size={12} className="shrink-0 animate-spin text-orange-500" />
            : blocked ? <ShieldAlert size={12} className="shrink-0 text-amber-600" />
            : failed ? <AlertTriangle size={12} className="shrink-0 text-red-600" />
            : <Check size={12} className="shrink-0 text-green-600" />}
          <span className="font-mono font-medium">{name}</span>
          <span className="truncate text-stone-500">{summarize(input)}</span>
        </button>
        {badges.map((b) => <GuardrailBadge key={b.label} badge={b} />)}
      </div>
      {open && (
        <div className="mt-1 space-y-1 rounded-md border border-stone-200 bg-stone-50 p-2 font-mono text-[11px] text-stone-700">
          <div><span className="font-sans font-semibold text-stone-500">arguments</span><pre className="whitespace-pre-wrap break-words">{pretty(input)}</pre></div>
          <div>
            <span className="font-sans font-semibold text-stone-500">result</span>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words">{running ? "running..." : errorText ?? pretty(output)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
