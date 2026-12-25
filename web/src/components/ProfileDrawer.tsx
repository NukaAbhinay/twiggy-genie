"use client";

import {
  ArrowLeft, Check, ChevronDown, ChevronRight, Crown, HelpCircle,
  Loader2, Lock, LogOut, MapPin, Receipt, ShieldAlert, User as UserIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, CITIES, DIETS, type User } from "@/lib/api";
import { AllergenPicker } from "./AllergenPicker";
import { RecentOrders } from "./RecentOrders";

type Section = "profile" | "address" | "allergens" | "orders" | "membership" | null;
const input = "w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

export function ProfileDrawer({
  open, user, token, onClose, onSaved, onLogout,
}: {
  open: boolean; user: User; token: string; onClose: () => void; onSaved: (u: User) => void; onLogout: () => void;
}) {
  const [f, setF] = useState({ name: "", city: "", address: "", diet: "nonveg", allergens: [] as string[], budget: "" });
  const [section, setSection] = useState<Section>(null);
  const [trueMember, setTrueMember] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setF({
      name: user.name ?? "", city: user.city ?? CITIES[0], address: user.address ?? "", diet: user.diet,
      allergens: user.allergens, budget: user.default_budget ? String(user.default_budget) : "",
    });
    setMsg(null);
    setHelpOpen(false);
    try {
      const saved = window.localStorage.getItem(`twiggy_true_${user.id}`);
      if (saved !== null) setTrueMember(saved === "1");
    } catch { }
  }, [open, user]);

  function toggleMembership() {
    const next = !trueMember;
    setTrueMember(next);
    try { window.localStorage.setItem(`twiggy_true_${user.id}`, next ? "1" : "0"); } catch { }
  }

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
      setMsg({ ok: true, text: "Profile updated." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const toggle = (s: Section) => setSection((cur) => (cur === s ? null : s));

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] transition-opacity duration-200 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      <aside
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-sm flex-col bg-[#f5f5f7] shadow-2xl transition-transform duration-300 ease-out ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <div className="min-h-0 flex-1 overflow-y-auto pb-20">
          {/* Swiggy-style curved coral-crimson header */}
          <div className="relative overflow-hidden rounded-b-[28px] bg-gradient-to-br from-[#e0633c] via-[#c84b4e] to-[#a93351] px-5 pb-6 pt-4 text-white shadow-md">
            <div className="pointer-events-none absolute -bottom-10 -right-8 h-36 w-36 rounded-full bg-white/10" />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back"
                className="rounded-full p-1.5 text-white/90 transition hover:bg-white/15"
              >
                <ArrowLeft size={20} />
              </button>
              <button
                type="button"
                onClick={() => setHelpOpen((v) => !v)}
                className="flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 text-xs font-bold text-white backdrop-blur hover:bg-black/30"
              >
                <HelpCircle size={13} /> Help
              </button>
            </div>

            <div className="mt-5">
              <h2 className="text-2xl font-extrabold tracking-tight text-white">{user.name || "Twiggy User"}</h2>
              <p className="mt-0.5 text-xs font-medium text-white/85">
                {user.email ?? `${user.city ?? "Bengaluru"} \u00B7 ${user.diet}`}
              </p>
            </div>

            {helpOpen && (
              <div className="mt-3 rounded-xl bg-black/25 p-2.5 text-[11px] leading-relaxed text-white/95 backdrop-blur">
                Your diet, allergens, and delivery address are enforced in backend code on every MCP tool call — Genie can never override them.
              </div>
            )}
          </div>

          <div className="space-y-3.5 px-4 pt-4">
            {/* Twiggy True Membership Card (Rs 9) */}
            <button
              type="button"
              onClick={() => toggle("membership")}
              className="flex w-full items-center justify-between rounded-2xl border border-stone-200/80 bg-white px-4 py-3.5 text-left shadow-xs transition hover:border-orange-200"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-black tracking-tight text-[#e0563c]">twiggy true</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white ${trueMember ? "bg-[#1BA672]" : "bg-[#FC8019]"}`}>
                    {trueMember ? "ACTIVE" : "\u20B99 / MO"}
                  </span>
                </div>
                <p className="mt-1 text-sm font-extrabold text-stone-900">
                  {trueMember ? "Free delivery & priority Genie active" : "Unlock Twiggy True at just \u20B99"}
                </p>
                <p className="text-xs text-stone-500">Explore all Twiggy True benefits</p>
              </div>
              <ChevronDown size={18} className={`shrink-0 text-stone-400 transition-transform ${section === "membership" ? "rotate-180" : ""}`} />
            </button>

            {section === "membership" && (
              <div className="tw-slide-up rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs text-stone-700">
                <ul className="space-y-1.5 font-medium">
                  <li className="flex items-center gap-2"><Check size={13} className="text-[#1BA672]" /> {"\u20B9"}0 delivery fee on all 120 partner restaurants</li>
                  <li className="flex items-center gap-2"><Check size={13} className="text-[#1BA672]" /> Priority Voice Agent Mode fast-path</li>
                  <li className="flex items-center gap-2"><Check size={13} className="text-[#1BA672]" /> Unlimited shared-link Group Orders</li>
                </ul>
                <button
                  type="button"
                  onClick={toggleMembership}
                  className={`mt-3 w-full rounded-xl py-2 text-xs font-extrabold text-white ${trueMember ? "bg-stone-800 hover:bg-stone-900" : "bg-[#FC8019] hover:bg-orange-600"}`}
                >
                  {trueMember ? "Active at \u20B99/mo (Manage)" : "Activate Twiggy True for \u20B99"}
                </button>
              </div>
            )}

            {/* 4 Quick-Action Tiles */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: "address" as Section, label: "My Addresses", Icon: MapPin },
                { id: "orders" as Section, label: "My Orders", Icon: Receipt },
                { id: "profile" as Section, label: "My Profile", Icon: UserIcon },
                { id: "allergens" as Section, label: "Allergen Shield", Icon: ShieldAlert },
              ].map(({ id, label, Icon }) => {
                const active = section === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggle(id)}
                    className={`flex flex-col items-start justify-between rounded-2xl border p-2.5 text-left transition active:scale-95 ${
                      active ? "border-[#FC8019] bg-orange-50 shadow-xs" : "border-stone-200/80 bg-white hover:border-stone-300"
                    }`}
                  >
                    <Icon size={18} className={active ? "text-[#FC8019]" : "text-stone-800"} />
                    <span className="mt-2.5 text-[11px] font-bold leading-tight text-stone-800">{label}</span>
                  </button>
                );
              })}
            </div>

            {msg && (
              <p className={`rounded-xl px-3 py-2 text-xs font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-red-50 text-red-700 ring-1 ring-red-200"}`}>
                {msg.text}
              </p>
            )}

            {/* Grouped Swiggy-style List Card */}
            <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white divide-y divide-stone-100">
              {/* Row 1: My Profile */}
              <div>
                <button type="button" onClick={() => toggle("profile")} className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-stone-50">
                  <span className="flex items-center gap-3 text-sm font-semibold text-stone-800">
                    <UserIcon size={17} className="text-stone-600" /> My Profile
                  </span>
                  <ChevronRight size={16} className={`text-stone-400 transition-transform ${section === "profile" ? "rotate-90" : ""}`} />
                </button>
                {section === "profile" && (
                  <form onSubmit={save} className="space-y-3 border-t border-stone-100 bg-stone-50/70 p-4">
                    <label className="block text-xs font-semibold text-stone-500">Name
                      <input className={`${input} mt-1`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs font-semibold text-stone-500">City
                        <select className={`${input} mt-1`} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>
                          {CITIES.map((c) => <option key={c}>{c}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs font-semibold text-stone-500">Diet
                        <select className={`${input} mt-1`} value={f.diet} onChange={(e) => setF({ ...f, diet: e.target.value })}>
                          {DIETS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                        </select>
                      </label>
                    </div>
                    <label className="block text-xs font-semibold text-stone-500">Default budget (INR)
                      <input className={`${input} mt-1`} type="number" min={1} value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} />
                    </label>
                    <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FC8019] py-2.5 text-xs font-extrabold uppercase tracking-wide text-white hover:bg-orange-600 disabled:opacity-60">
                      {busy && <Loader2 size={14} className="animate-spin" />} Save profile
                    </button>
                  </form>
                )}
              </div>

              {/* Row 2: My Addresses */}
              <div>
                <button type="button" onClick={() => toggle("address")} className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-stone-50">
                  <span className="flex items-center gap-3 text-sm font-semibold text-stone-800">
                    <MapPin size={17} className="text-stone-600" /> My Addresses
                  </span>
                  <ChevronRight size={16} className={`text-stone-400 transition-transform ${section === "address" ? "rotate-90" : ""}`} />
                </button>
                {section === "address" && (
                  <form onSubmit={save} className="space-y-2.5 border-t border-stone-100 bg-stone-50/70 p-4">
                    <label className="block text-xs font-semibold text-stone-500">Saved delivery address
                      <textarea className={`${input} mt-1`} rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
                    </label>
                    <p className="flex items-start gap-1.5 rounded-xl bg-orange-50 px-3 py-2 text-[11px] font-medium text-orange-900">
                      <Lock size={12} className="mt-0.5 shrink-0 text-[#1BA672]" />
                      Orders are always delivered here. Genie cannot be tricked into delivering elsewhere.
                    </p>
                    <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FC8019] py-2.5 text-xs font-extrabold uppercase tracking-wide text-white hover:bg-orange-600 disabled:opacity-60">
                      {busy && <Loader2 size={14} className="animate-spin" />} Save address
                    </button>
                  </form>
                )}
              </div>

              {/* Row 3: Allergen Shield */}
              <div>
                <button type="button" onClick={() => toggle("allergens")} className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-stone-50">
                  <span className="flex items-center gap-3 text-sm font-semibold text-stone-800">
                    <ShieldAlert size={17} className="text-stone-600" /> Allergen Shield
                    {f.allergens.length > 0 && (
                      <span className="rounded bg-[#FC8019] px-1.5 py-0.5 text-[10px] font-extrabold text-white">{f.allergens.length} ON</span>
                    )}
                  </span>
                  <ChevronRight size={16} className={`text-stone-400 transition-transform ${section === "allergens" ? "rotate-90" : ""}`} />
                </button>
                {section === "allergens" && (
                  <form onSubmit={save} className="space-y-3 border-t border-stone-100 bg-stone-50/70 p-4">
                    <AllergenPicker value={f.allergens} onChange={(v) => setF({ ...f, allergens: v })} />
                    <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FC8019] py-2.5 text-xs font-extrabold uppercase tracking-wide text-white hover:bg-orange-600 disabled:opacity-60">
                      {busy && <Loader2 size={14} className="animate-spin" />} Save allergens
                    </button>
                  </form>
                )}
              </div>

              {/* Row 4: Twiggy True Rewards */}
              <button type="button" onClick={() => toggle("membership")} className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-stone-50">
                <span className="flex items-center gap-3 text-sm font-semibold text-stone-800">
                  <Crown size={17} className="text-stone-600" /> Twiggy True
                  <span className="rounded bg-[#FC8019] px-1.5 py-0.5 text-[10px] font-extrabold text-white">{"\u20B9"}9 NEW</span>
                </span>
                <ChevronRight size={16} className="text-stone-400" />
              </button>

              {/* Row 5: My Orders */}
              <div>
                <button type="button" onClick={() => toggle("orders")} className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-stone-50">
                  <span className="flex items-center gap-3 text-sm font-semibold text-stone-800">
                    <Receipt size={17} className="text-stone-600" /> My Orders
                  </span>
                  <ChevronRight size={16} className={`text-stone-400 transition-transform ${section === "orders" ? "rotate-90" : ""}`} />
                </button>
                {section === "orders" && (
                  <div className="border-t border-stone-100 bg-stone-50/70 p-3">
                    <RecentOrders token={token} refreshKey={open ? 1 : 0} />
                  </div>
                )}
              </div>

              {/* Row 6: Log out */}
              <button type="button" onClick={onLogout} className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-red-50/60">
                <span className="flex items-center gap-3 text-sm font-semibold text-red-600">
                  <LogOut size={17} /> Log out
                </span>
                <ChevronRight size={16} className="text-red-300" />
              </button>
            </div>
          </div>
        </div>

        {/* Floating black Swiggy-style bottom pill */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <button
            type="button"
            onClick={() => setSection("orders")}
            className="pointer-events-auto rounded-full bg-stone-950 px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-xl transition hover:bg-stone-800 active:scale-95"
          >
            Browse Past Orders
          </button>
        </div>
      </aside>
    </>
  );
}