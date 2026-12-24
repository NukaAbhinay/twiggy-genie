"use client";

import { Loader2, LogOut, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, CITIES, DIETS, type User } from "@/lib/api";
import { AllergenPicker } from "./AllergenPicker";

const input = "w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

export function ProfileDrawer({
  open, user, token, onClose, onSaved, onLogout,
}: {
  open: boolean; user: User; token: string; onClose: () => void; onSaved: (u: User) => void; onLogout: () => void;
}) {
  const [f, setF] = useState({ name: "", city: "", address: "", diet: "nonveg", allergens: [] as string[], budget: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setF({
      name: user.name ?? "", city: user.city ?? CITIES[0], address: user.address ?? "", diet: user.diet,
      allergens: user.allergens, budget: user.default_budget ? String(user.default_budget) : "",
    });
    setMsg(null);
  }, [open, user]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const { user: u } = await api<{ user: User }>("/api/profile", {
        token, method: "PATCH",
        body: {
          ...(f.name.trim() ? { name: f.name.trim() } : {}),
          city: f.city, diet: f.diet, allergens: f.allergens,
          ...(f.address.trim() ? { address: f.address.trim() } : {}),
          default_budget: f.budget ? Number(f.budget) : null,
        },
      });
      onSaved(u);
      setMsg({ ok: true, text: "Saved." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div onClick={onClose} className={`fixed inset-0 z-30 bg-black/30 transition ${open ? "opacity-100" : "pointer-events-none opacity-0"}`} />
      <aside className={`fixed right-0 top-0 z-40 flex h-full w-full max-w-sm flex-col bg-white shadow-xl transition-transform ${open ? "translate-x-0" : "translate-x-full"}`}>
        <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
          <h2 className="font-semibold">Your profile</h2>
          <button onClick={onClose} className="rounded-md p-1 text-stone-500 hover:bg-stone-100" aria-label="Close"><X size={18} /></button>
        </div>
        <form onSubmit={save} className="flex-1 space-y-3 overflow-y-auto p-4">
          <label className="block text-xs font-medium text-stone-500">Name
            <input className={`${input} mt-1`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-stone-500">City
              <select className={`${input} mt-1`} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>
                {CITIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium text-stone-500">Diet
              <select className={`${input} mt-1`} value={f.diet} onChange={(e) => setF({ ...f, diet: e.target.value })}>
                {DIETS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-xs font-medium text-stone-500">Delivery address
            <textarea className={`${input} mt-1`} rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          </label>
          <label className="block text-xs font-medium text-stone-500">Default budget (INR)
            <input className={`${input} mt-1`} type="number" min={1} value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} />
          </label>
          <div>
            <p className="mb-1.5 text-xs font-medium text-stone-500">Allergens</p>
            <AllergenPicker value={f.allergens} onChange={(v) => setF({ ...f, allergens: v })} />
          </div>
          <p className="rounded-lg bg-orange-50 px-3 py-2 text-xs text-orange-800">
            Orders are always delivered to this saved address. Genie cannot be told to deliver elsewhere.
          </p>
          {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60">
            {busy && <Loader2 size={16} className="animate-spin" />} Save changes
          </button>
        </form>
        <div className="border-t border-stone-100 p-4">
          <button onClick={onLogout} className="flex w-full items-center justify-center gap-2 rounded-lg border border-stone-200 py-2 text-sm text-stone-600 hover:bg-stone-50">
            <LogOut size={15} /> Log out
          </button>
        </div>
      </aside>
    </>
  );
}
