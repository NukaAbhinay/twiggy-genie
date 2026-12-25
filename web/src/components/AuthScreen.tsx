"use client";

import { Loader2, Mic, PlugZap, ShieldCheck, Truck } from "lucide-react";
import { useState } from "react";
import { api, CITIES, DIETS, loginWithPersona, PERSONAS, type User } from "@/lib/api";
import { foodPhoto } from "@/lib/foodVisuals";
import { AllergenPicker } from "./AllergenPicker";
import { FoodImage } from "./FoodImage";

const input = "w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

const FEATURES = [
  { Icon: ShieldCheck, title: "Safety enforced in code", text: "Diet and allergen blocks, single-use confirmations and a ₹2,000 gate run on the server." },
  { Icon: Mic, title: "Talk to Genie", text: "Voice Agent Mode, English and Hinglish, hands-free from craving to checkout." },
  { Icon: PlugZap, title: "A real MCP server", text: "The same 8 tools Genie uses are open to Claude Desktop, Cursor and Inspector." },
  { Icon: Truck, title: "Live order tracking", text: "Placed, accepted, preparing, on the way, delivered, streamed in real time." },
];

const PERSONA_STYLE: Record<string, string> = {
  "veg-peanut": "from-green-500 to-emerald-700",
  jain: "from-amber-400 to-orange-600",
  "nonveg-shellfish": "from-rose-500 to-red-700",
};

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
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* left: appetizing showcase */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#4a1605] via-[#b3380a] to-[#fc8019] p-6 text-white sm:p-10 lg:w-[52%] lg:p-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-amber-300/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-black/30 blur-3xl" />

        <div className="relative z-10 flex items-center gap-2">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-2xl shadow-lg">🧞</span>
          <span className="text-2xl font-extrabold tracking-tight">twiggy</span>
          <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold tracking-widest">GENIE</span>
        </div>

        <div className="relative z-10 mt-8 lg:mt-0">
          <h1 className="max-w-lg text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Hungry?<br /><span className="text-amber-200">Just ask Genie.</span>
          </h1>
          <p className="mt-4 max-w-md text-base text-white/85">Chat or talk to order food that is safe for your diet and allergies. Every guardrail lives in server code.</p>

          <div className="mt-8 hidden grid-cols-2 gap-3 sm:grid">
            {FEATURES.map(({ Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur">
                <Icon size={18} className="text-amber-200" />
                <p className="mt-1.5 text-sm font-bold">{title}</p>
                <p className="mt-0.5 text-xs leading-snug text-white/75">{text}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="pointer-events-none relative z-10 mt-8 hidden gap-3 lg:flex">
          {(["Biryani", "Street Food", "Desserts", "South Indian"] as const).map((c, i) => (
            <FoodImage key={c} src={foodPhoto(c, `auth-${c}`, 360)} cuisine={c} emojiClass="text-4xl"
              className={`h-28 w-28 rounded-3xl border-2 border-white/80 shadow-2xl ${i % 2 ? "translate-y-4 rotate-3" : "-rotate-3"}`} />
          ))}
        </div>
      </section>

      {/* right: login / signup + demo personas */}
      <section className="flex flex-1 items-start justify-center bg-stone-50 p-5 sm:p-8 lg:items-center">
        <div className="w-full max-w-md space-y-5">
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-orange-600"><ShieldCheck size={14} /> Try a demo persona, one click</p>
            <div className="grid gap-2.5">
              {PERSONAS.map((p) => (
                <button
                  key={p.key} disabled={!!busy}
                  onClick={() => run(p.key, async () => { const r = await loginWithPersona(p.body); onAuth(r.token, r.user); })}
                  className="group flex items-center gap-3 overflow-hidden rounded-2xl border border-stone-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-lg disabled:opacity-60"
                >
                  <span className={`grid h-full w-16 shrink-0 place-items-center self-stretch bg-gradient-to-br text-3xl ${PERSONA_STYLE[p.key] ?? "from-orange-400 to-orange-600"}`}>{p.emoji}</span>
                  <span className="flex-1 py-3">
                    <span className="block text-sm font-extrabold text-stone-900">{p.title}</span>
                    <span className="block text-xs text-stone-500">{p.sub} · budget ₹{p.body.budget}</span>
                  </span>
                  <span className="pr-4 text-xs font-bold uppercase text-orange-600 opacity-0 transition group-hover:opacity-100">
                    {busy === p.key ? <Loader2 size={16} className="animate-spin" /> : "Start →"}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={submit} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex gap-1 rounded-xl bg-stone-100 p-1 text-sm">
              {(["login", "signup"] as const).map((t) => (
                <button
                  key={t} type="button" onClick={() => { setTab(t); setError(null); }}
                  className={`flex-1 rounded-lg py-2 font-bold ${tab === t ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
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
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600 disabled:opacity-60"
            >
              {(busy === "login" || busy === "signup") && <Loader2 size={16} className="animate-spin" />}
              {tab === "login" ? "Log in" : "Create account"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
