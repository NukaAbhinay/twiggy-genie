"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { api, CITIES, DIETS, loginWithPersona, PERSONAS, type User } from "@/lib/api";
import { AllergenPicker } from "./AllergenPicker";

const input = "w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

export function AuthScreen({ onAuth }: { onAuth: (token: string, user: User) => void }) {
  const [tab, setTab] = useState<"login" | "signup">("login");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({
    email: "", password: "", name: "", city: "Bengaluru", address: "", diet: "nonveg", allergens: [] as string[], budget: "",
  });
  const set = (k: keyof typeof f, v: string | string[]) => setF((p) => ({ ...p, [k]: v }));

  async function run<T>(label: string, fn: () => Promise<T>) {
    setBusy(label);
    setError(null);
    try { return await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    return run(tab, async () => {
      if (tab === "login") {
        const { token, user } = await api<{ token: string; user: User }>("/api/auth/login", {
          method: "POST", body: { email: f.email, password: f.password },
        });
        onAuth(token, user);
      } else {
        const { token, user } = await api<{ token: string; user: User }>("/api/auth/signup", {
          method: "POST",
          body: {
            email: f.email, password: f.password, city: f.city, diet: f.diet, allergens: f.allergens,
            ...(f.name.trim() ? { name: f.name.trim() } : {}),
            ...(f.address.trim() ? { address: f.address.trim() } : {}),
            ...(f.budget ? { default_budget: Number(f.budget) } : {}),
          },
        });
        onAuth(token, user);
      }
    });
  };

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="text-4xl">🧞</div>
          <h1 className="mt-1 text-2xl font-bold text-stone-900">Twiggy Genie</h1>
          <p className="mt-1 text-sm text-stone-500">Chat to order. Diet and allergen safety is enforced in code, not just in the prompt.</p>
        </div>

        <div className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-orange-600">
            <ShieldCheck size={14} /> Try a demo persona (1 click)
          </p>
          <div className="grid gap-2">
            {PERSONAS.map((p) => (
              <button
                key={p.key}
                disabled={!!busy}
                onClick={() => run(p.key, async () => { const r = await loginWithPersona(p.body); onAuth(r.token, r.user); })}
                className="flex items-center gap-3 rounded-xl border border-stone-200 px-3 py-2.5 text-left transition hover:border-orange-300 hover:bg-orange-50 disabled:opacity-60"
              >
                <span className="text-xl">{p.emoji}</span>
                <span className="flex-1">
                  <span className="block text-sm font-medium text-stone-900">{p.title}</span>
                  <span className="block text-xs text-stone-500">{p.sub}</span>
                </span>
                {busy === p.key && <Loader2 size={16} className="animate-spin text-orange-500" />}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex gap-1 rounded-lg bg-stone-100 p-1 text-sm">
            {(["login", "signup"] as const).map((t) => (
              <button
                key={t} type="button" onClick={() => { setTab(t); setError(null); }}
                className={`flex-1 rounded-md py-1.5 font-medium capitalize ${tab === t ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
              >
                {t === "login" ? "Log in" : "Sign up"}
              </button>
            ))}
          </div>

          <input className={input} type="email" placeholder="Email" required value={f.email} onChange={(e) => set("email", e.target.value)} />
          <input className={input} type="password" placeholder="Password (min 8 characters)" required minLength={8} value={f.password} onChange={(e) => set("password", e.target.value)} />

          {tab === "signup" && (
            <>
              <input className={input} placeholder="Name (optional)" value={f.name} onChange={(e) => set("name", e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <select className={input} value={f.city} onChange={(e) => set("city", e.target.value)}>
                  {CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
                <select className={input} value={f.diet} onChange={(e) => set("diet", e.target.value)}>
                  {DIETS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </div>
              <input className={input} placeholder="Delivery address" required value={f.address} onChange={(e) => set("address", e.target.value)} />
              <input className={input} type="number" min={1} placeholder="Default budget in INR (optional)" value={f.budget} onChange={(e) => set("budget", e.target.value)} />
              <div>
                <p className="mb-1.5 text-xs font-medium text-stone-500">Allergens</p>
                <AllergenPicker value={f.allergens} onChange={(v) => set("allergens", v)} />
              </div>
            </>
          )}

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button
            disabled={!!busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:opacity-60"
          >
            {(busy === "login" || busy === "signup") && <Loader2 size={16} className="animate-spin" />}
            {tab === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
