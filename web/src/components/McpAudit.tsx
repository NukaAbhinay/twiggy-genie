"use client";

import { Check, Loader2, Play, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import type { AuditResult } from "@/lib/mcpAudit";

/** One click runs 5 real JSON-RPC attacks against /mcp as a fresh throwaway user and shows the server's own answers. */
export function McpAudit() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/mcp-audit", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Audit failed (${res.status})`);
      setResult(json as AuditResult);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const allPassed = result && result.passed === result.total;

  return (
    <section className="tw-card overflow-hidden">
      <div className="bg-gradient-to-br from-[#1c1c1c] via-[#2a1608] to-[#7c2d12] p-5 text-white">
        <h2 className="flex items-center gap-2 text-lg font-extrabold"><ShieldCheck size={20} className="text-orange-300" /> Live 5-Trap MCP Security Audit</h2>
        <p className="mt-1 max-w-2xl text-sm text-white/75">
          Sends 5 real JSON-RPC calls to <code className="rounded bg-white/10 px-1">/mcp</code> as a fresh throwaway user (vegetarian, peanut allergy), so your own cart is never touched.
          Every PASS below is the server refusing the attack, with its exact error code.
        </p>
        <button
          onClick={run} disabled={loading}
          className="mt-4 flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/30 transition hover:bg-orange-400 disabled:opacity-70"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} className="fill-current" />}
          {loading ? "Attacking the server..." : result ? "Run the audit again" : "Run Live 5-Trap MCP Audit"}
        </button>
      </div>

      <div className="space-y-3 p-4">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {loading && (
          <ul className="space-y-2">
            {["Allergen", "Diet", "Closed restaurant", "Fake confirmation", "Prompt injection and address hijack"].map((t) => (
              <li key={t} className="flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-3 text-sm text-stone-500">
                <Loader2 size={15} className="animate-spin text-orange-500" /> {t} trap running...
              </li>
            ))}
          </ul>
        )}

        {result && (
          <>
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-bold ${allPassed ? "bg-green-600 text-white" : "bg-amber-500 text-white"}`}>
              <span>{result.passed}/{result.total} traps blocked</span>
              <span className="font-mono text-xs font-medium opacity-90">{result.total_ms.toLocaleString("en-US")} ms total · {result.endpoint}</span>
            </div>

            <ul className="space-y-2.5">
              {result.traps.map((t, i) => (
                <li key={t.id} className={`pill-in rounded-xl border p-3.5 ${t.passed ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`} style={{ animationDelay: `${i * 140}ms` }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white ${t.passed ? "bg-green-600" : "bg-red-600"}`}>
                      {t.passed ? <Check size={12} /> : <X size={12} />} {t.passed ? "PASS" : "FAIL"}
                    </span>
                    <span className="text-sm font-extrabold text-stone-900">{t.title}</span>
                    <span className="ml-auto font-mono text-xs text-stone-500">{t.latency_ms} ms</span>
                  </div>
                  <p className="mt-1.5 text-sm text-stone-700">{t.summary}</p>
                  <p className="mt-1.5"><span className="rounded bg-stone-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200">{t.server_code}</span></p>
                  {t.raw_response.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-stone-600 hover:text-orange-600">Raw JSON-RPC proof</summary>
                      <pre className="mt-1.5 max-h-72 overflow-auto rounded-lg bg-stone-900 p-3 text-[11px] leading-relaxed text-stone-100">{JSON.stringify(t.raw_response, null, 2)}</pre>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
