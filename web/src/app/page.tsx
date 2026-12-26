"use client";

import { ChevronDown, Flame, FlaskConical, Loader2, LocateFixed, MapPin, MessageCircle, Mic, ShoppingBag, Store } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ActiveOrderPill } from "@/components/ActiveOrderPill";
import { AgentModeOverlay } from "@/components/AgentModeOverlay";
import { AuthScreen } from "@/components/AuthScreen";
import { BrowseTab } from "@/components/BrowseTab";
import { CartBar, CartSheet } from "@/components/CartDrawer";
import { CartPanel } from "@/components/CartPanel";
import { ComboBuilderModal } from "@/components/ComboBuilderModal";
import { GroupOrderModal } from "@/components/GroupOrderModal";
import { Chat } from "@/components/Chat";
import { LabTab } from "@/components/LabTab";
import { ProfileDrawer } from "@/components/ProfileDrawer";
import { RecentOrders } from "@/components/RecentOrders";
import { TasteDnaCard } from "@/components/TasteDnaCard";
import { api, CITIES, tokenStore, type Cart, type User } from "@/lib/api";
import { CartProvider } from "@/lib/cartContext";
import { GenieChatProvider } from "@/lib/genieChat";

type Tab = "browse" | "chat" | "lab";
const CITY_META: Record<string, { addr: string; lat: number; lng: number }> = {
  Bengaluru: { addr: "Indiranagar, Bengaluru", lat: 12.9716, lng: 77.5946 },
  Hyderabad: { addr: "Jubilee Hills, Hyderabad", lat: 17.385, lng: 78.4867 },
  Mumbai: { addr: "Bandra West, Mumbai", lat: 19.076, lng: 72.8777 },
  Delhi: { addr: "Connaught Place, New Delhi", lat: 28.6139, lng: 77.209 },
  Pune: { addr: "Koregaon Park, Pune", lat: 18.5204, lng: 73.8567 },
  Chennai: { addr: "Anna Nagar, Chennai", lat: 13.0827, lng: 80.2707 },
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const TABS = [
  { id: "browse", label: "Browse", short: "Browse", Icon: Store },
  { id: "chat", label: "Genie Chat", short: "Genie", Icon: MessageCircle },
  { id: "lab", label: "Safety & MCP Lab", short: "Lab", Icon: FlaskConical },
] as const;

export default function Home() {
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);
  const [booting, setBooting] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [locStatus, setLocStatus] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [pendingCity, setPendingCity] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("browse");
  const [prompt, setPrompt] = useState<{ id: number; text: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [comboOpen, setComboOpen] = useState(false);
  const [groupModal, setGroupModal] = useState<{ open: boolean; restaurantId?: string }>({ open: false });
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    const token = tokenStore.get();
    if (!token) return void setBooting(false);
    api<{ user: User }>("/api/profile", { token })
      .then(({ user }) => setSession({ token, user }))
      .catch(() => tokenStore.clear())
      .finally(() => setBooting(false));
  }, []);

  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    api<Cart>("/api/cart", { token }).then(setCart).catch(() => { });
  }, [token, refreshKey]);

  const login = (t: string, user: User) => { tokenStore.set(t); setSession({ token: t, user }); setTab("browse"); };
  const logout = () => { tokenStore.clear(); setSession(null); setCart(null); setProfileOpen(false); setAgentOpen(false); };
  const askGenie = useCallback((text: string) => { setPrompt({ id: Date.now(), text }); setTab("chat"); setCartOpen(false); }, []);
  const openCart = useCallback(() => { setCartOpen(true); }, []);

  const applyCity = useCallback((nextCity: string, clearCartFirst = false) => {
    if (!session) return;
    const nextAddr = CITY_META[nextCity]?.addr ?? nextCity;
    setLocOpen(false);
    setLocStatus(null);
    setPendingCity(null);
    if (clearCartFirst) {
      api<Cart>("/api/cart", { token: session.token, method: "DELETE" }).then(setCart).catch(() => { });
    }
    let savedCityAddr = "";
    try { savedCityAddr = (JSON.parse(localStorage.getItem("twiggy_city_addresses_v1") || "{}") as Record<string, string>)[nextCity] || ""; } catch {}
    const meta = CITY_META[nextCity];
    setSession((s) => (s ? { ...s, user: { ...s.user, city: nextCity, ...(savedCityAddr ? { address: savedCityAddr } : {}) } } : s));
    api<{ user: User }>("/api/profile", {
      token: session.token,
      method: "PATCH",
      body: {
        city: nextCity,
        ...(meta ? { lat: meta.lat, lng: meta.lng } : {}),
        ...(savedCityAddr ? { address: savedCityAddr } : {}),
      },
    })
      .then(({ user: u }) => setSession((s) => (s ? { ...s, user: u } : s)))
      .catch(() => { });
  }, [session]);

  const selectCity = (nextCity: string) => {
    if (!session) return;
    if (nextCity === session.user.city) { setLocOpen(false); return; }
    // Swiggy-style check: warn if cart has items from another city (location not reachable)
    if (cart && cart.item_count > 0) {
      setPendingCity(nextCity);
      setLocStatus(`Your current cart is from ${session.user.city}. ${nextCity} is not reachable from that restaurant.`);
      return;
    }
    applyCity(nextCity);
  };

  const [outOfZone, setOutOfZone] = useState<{ distKm: number; nearestCity: string } | null>(null);
  const [waitlistJoined, setWaitlistJoined] = useState<boolean>(() => {
    try { return localStorage.getItem("twiggy_city_waitlist") === "1"; } catch { return false; }
  });

  useEffect(() => {
    const open = () => setAgentOpen(true);
    window.addEventListener("twiggy:open-agent", open);
    return () => window.removeEventListener("twiggy:open-agent", open);
  }, []);

  const detectLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocStatus("GPS is not supported in this browser. Pick a serviceable city below.");
      return;
    }
    setLocating(true);
    setLocStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        let bestCity: string = CITIES[0];
        let bestDist = Infinity;
        for (const c of CITIES) {
          const m = CITY_META[c];
          if (!m) continue;
          const d = haversineKm(latitude, longitude, m.lat, m.lng);
          if (d < bestDist) { bestDist = d; bestCity = c; }
        }
        if (bestDist <= 80) {
          setOutOfZone(null);
          selectCity(bestCity);
        } else {
          setLocStatus(null);
          setOutOfZone({ distKm: Math.round(bestDist), nearestCity: bestCity });
        }
      },
      () => {
        setLocating(false);
        setLocStatus("Location permission denied. Pick a serviceable city below.");
      },
      { timeout: 6000 },
    );
  };

  if (booting) return <div className="flex h-dvh items-center justify-center text-stone-400"><Loader2 className="animate-spin" /></div>;
  if (!session) return <AuthScreen onAuth={login} />;

  const { user } = session;
  const itemCount = cart?.item_count ?? 0;
  const checkout = () => askGenie("Check out my cart and show me the bill");
  const sidebar = (
    <>
      <CartPanel token={session.token} cart={cart} user={user} onUserUpdate={(u) => setSession((s) => (s ? { ...s, user: u } : s))} onCart={setCart} onCheckout={checkout} onOrderPlaced={refresh} onGroup={() => setGroupModal({ open: true, restaurantId: cart?.restaurant?.id })} />
      <TasteDnaCard token={session.token} refreshKey={refreshKey} onReorder={() => askGenie("Order my usual")} />
      <RecentOrders token={session.token} refreshKey={refreshKey} />
    </>
  );

  return (
    <CartProvider value={{ token: session.token, cart, setCart }}>
      <GenieChatProvider token={session.token} userId={user.id}>
        <div className="flex h-dvh w-full flex-col overflow-hidden">
          <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-2 px-3 py-2 md:px-4 md:py-2.5">
              <div className="relative flex min-w-0 items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#FC8019] text-white shadow-md shadow-orange-500/30 md:h-9 md:w-9">
                  <Flame size={18} fill="currentColor" />
                </span>
                <span className="hidden text-lg font-extrabold tracking-tight text-[#FC8019] sm:inline md:text-xl">twiggy</span>

                {/* Single Swiggy-style Location Switcher */}
                <button
                  type="button"
                  onClick={() => { setLocOpen((v) => !v); setPendingCity(null); setLocStatus(null); }}
                  className="flex min-w-0 items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1.5 text-xs font-bold text-stone-800 transition hover:bg-orange-50 hover:text-orange-700"
                >
                  <MapPin size={13} className="shrink-0 text-[#FC8019]" />
                  <span className="max-w-[110px] truncate sm:max-w-[160px]">{user.city ?? "Select city"}</span>
                  <ChevronDown size={13} className="shrink-0 text-stone-400" />
                </button>

                {locOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setLocOpen(false)} />
                    <div className="tw-slide-up absolute left-0 top-11 z-50 w-72 overflow-hidden rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl">
                      <button
                        type="button"
                        disabled={locating}
                        onClick={detectLocation}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-extrabold text-orange-700 hover:bg-orange-100 disabled:opacity-60"
                      >
                        {locating ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />}
                        {locating ? "Detecting GPS..." : "Use my current location"}
                      </button>

                      {outOfZone && (
                        <div className="mt-2.5 rounded-2xl border border-orange-200 bg-gradient-to-b from-orange-50/90 to-white p-3 text-center">
                          <svg viewBox="0 0 120 64" className="mx-auto h-14 w-28" aria-hidden="true">
                            <ellipse cx="60" cy="57" rx="44" ry="5" fill="#FDE6D2" />
                            <path d="M22 44h34l8-14h12l6 10h8v6H22z" fill="#FC8019" />
                            <rect x="24" y="30" width="18" height="14" rx="3" fill="#152421" />
                            <circle cx="34" cy="48" r="7" fill="#1F2937" /><circle cx="34" cy="48" r="3" fill="#FFF" />
                            <circle cx="78" cy="48" r="7" fill="#1F2937" /><circle cx="78" cy="48" r="3" fill="#FFF" />
                            <circle cx="96" cy="20" r="11" fill="#1BA672" />
                            <path d="M96 13c-3 0-5 2.2-5 5 0 3.7 5 9 5 9s5-5.3 5-9c0-2.8-2-5-5-5zm0 6.8a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6z" fill="#FFF" />
                            <path d="M12 36h6M9 41h9" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                          </svg>
                          <p className="mt-1 text-xs font-extrabold text-stone-900">We{"\u2019"}re not in your city yet!</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-stone-600">
                            You{"\u2019"}re ~{outOfZone.distKm} km from our {outOfZone.nearestCity} hub. Hang tight {"\u2014"} we{"\u2019"}ll notify you the moment Twiggy lands here!
                          </p>
                          <button
                            type="button"
                            onClick={() => { setWaitlistJoined(true); try { localStorage.setItem("twiggy_city_waitlist", "1"); } catch {} }}
                            className={`mt-2 w-full rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                              waitlistJoined
                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                                : "bg-[#152421] text-white hover:bg-stone-800"
                            }`}
                          >
                            {waitlistJoined ? "\u2713 You\u2019re on the waitlist! We\u2019ll notify you" : "\u{1F514} Notify me when we launch"}
                          </button>
                        </div>
                      )}

                      {locStatus && (
                        <div className="mt-2.5 rounded-xl bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
                          <p>{locStatus}</p>
                          {pendingCity && (
                            <button
                              type="button"
                              onClick={() => applyCity(pendingCity, true)}
                              className="mt-2 w-full rounded-lg bg-[#FC8019] py-1.5 text-[11px] font-extrabold text-white hover:bg-orange-600"
                            >
                              Clear cart &amp; switch to {pendingCity}
                            </button>
                          )}
                        </div>
                      )}

                      <p className="mt-3 px-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">Serviceable cities</p>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        {CITIES.map((c) => {
                          const active = user.city === c;
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => selectCity(c)}
                              className={`rounded-xl px-2.5 py-2 text-left text-xs font-bold transition ${active ? "bg-[#FC8019] text-white" : "bg-stone-50 text-stone-700 hover:bg-stone-100"}`}
                            >
                              {c}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-2.5 px-1 text-[10px] text-stone-400">
                        Delivering to: <span className="font-semibold text-stone-600">{user.address && user.city && user.address.toLowerCase().includes(user.city.toLowerCase()) ? user.address : `No address saved in ${user.city ?? "this city"} yet`}</span>
                      </p>
                    </div>
                  </>
                )}
              </div>

              <nav className="hidden md:flex md:rounded-full md:bg-stone-100 md:p-1" aria-label="Sections">
                {TABS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    aria-current={tab === id ? "page" : undefined}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold transition ${tab === id ? "bg-white text-orange-600 shadow-sm" : "text-stone-500 hover:text-stone-800"}`}
                  >
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </nav>

              <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
                <button
                  onClick={() => setAgentOpen(true)}
                  className="agent-btn flex items-center gap-1 rounded-full bg-[#FC8019] px-2.5 py-1.5 text-xs font-extrabold text-white shadow-md shadow-orange-500/30 sm:px-3.5 sm:py-2 sm:text-sm"
                  aria-label="Open voice Agent Mode"
                >
                  <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0" aria-hidden="true"><path d="M12 2.5c0 2 1.7 2.8 1.7 4.5 0 1.1-.8 1.8-1.7 1.8s-1.7-.7-1.7-1.8C10.3 5.3 12 4.5 12 2.5Z" fill="#FDE047"/><path d="M5.5 14.5c0-2.2 2.6-3.8 6.2-3.8 3.2 0 5.3 1.2 6.8 2.5l2.5-1.4c.6-.3 1.3.3 1 .9l-1.8 3.2c-1.2 2.2-3.8 3.4-7.1 3.4-4.2 0-7.6-2.1-7.6-4.8Z" fill="#FFFFFF"/><path d="M5.5 14c-1.8 0-2.8.9-2.8 2s1 2 2.8 2" stroke="#FDE68A" strokeWidth="1.6" strokeLinecap="round"/><rect x="8.5" y="19.8" width="7" height="1.8" rx="0.9" fill="#FDE68A"/></svg> <span className="hidden sm:inline">Agent Mode</span><span className="sm:hidden">Agent</span>
                </button>
                <button
                  onClick={() => setCartOpen(true)}
                  className="relative rounded-full border border-stone-200 bg-white p-2 text-stone-700 hover:border-orange-300 hover:text-orange-600"
                  aria-label="Open cart"
                >
                  <ShoppingBag size={16} />
                  {itemCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FC8019] px-1 text-[10px] font-bold text-white">
                      {itemCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setProfileOpen(true)}
                  className="grid h-8 w-8 place-items-center rounded-full bg-stone-900 text-xs font-extrabold uppercase text-white hover:bg-stone-700 md:h-9 md:w-9 md:text-sm"
                  aria-label="Open profile"
                >
                  {(user.name ?? user.email ?? "G").charAt(0)}
                </button>
              </div>
            </div>

            <nav className="grid grid-cols-3 border-t border-stone-100 md:hidden" aria-label="Mobile sections">
              {TABS.map(({ id, short, Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  aria-current={tab === id ? "page" : undefined}
                  className={`flex items-center justify-center gap-1 border-b-2 py-2 text-xs font-bold transition ${tab === id ? "border-[#FC8019] text-[#FC8019]" : "border-transparent text-stone-500"}`}
                >
                  <Icon size={14} /> {short}
                </button>
              ))}
            </nav>
          </header>

          <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
            <div className="h-full min-h-0 min-w-0 overflow-hidden">
              <div className={tab === "chat" ? "h-full" : "hidden"}>
                <Chat token={session.token} user={user} onActivity={refresh} incoming={prompt} onCombo={() => setComboOpen(true)} />
              </div>
              {tab === "browse" && (
                <BrowseTab
                  token={session.token}
                  user={user}
                  onCart={refresh}
                  onAskGenie={askGenie}
                  onCombo={() => setComboOpen(true)}
                  onGroup={(id) => setGroupModal({ open: true, restaurantId: id })}
                  cartCount={itemCount}
                  onOpenCart={openCart}
                />
              )}
              {tab === "lab" && <LabTab token={session.token} user={user} onAttack={askGenie} />}
            </div>
          </main>

          <ActiveOrderPill token={session.token} refreshKey={refreshKey} onOrderChange={refresh} hasCartBar={itemCount > 0} />
          <CartBar
            cart={cart}
            onOpen={() => setCartOpen(true)}
            onClear={() => api<Cart>("/api/cart", { token: session.token, method: "DELETE" }).then(setCart).catch(() => { })}
          />
          <CartSheet open={cartOpen} onClose={() => setCartOpen(false)}>{sidebar}</CartSheet>

          <ProfileDrawer
            open={profileOpen} user={user} token={session.token}
            onClose={() => setProfileOpen(false)} onSaved={(u) => setSession({ token: session.token, user: u })} onLogout={logout}
          />

          <ComboBuilderModal open={comboOpen} onClose={() => setComboOpen(false)} onBuild={(text) => { setComboOpen(false); askGenie(text); }} />

          <GroupOrderModal
            open={groupModal.open} restaurantId={groupModal.restaurantId} token={session.token} userId={user.id}
            onClose={() => setGroupModal({ open: false })}
            onMerged={(c) => { setCart(c); setGroupModal({ open: false }); askGenie("Check out my cart and show me the bill"); }}
          />

          {agentOpen && (
            <AgentModeOverlay
              user={user}
              onExit={(hadActivity) => { setAgentOpen(false); refresh(); if (hadActivity) setTab("chat"); }}
            />
          )}
        </div>
      </GenieChatProvider>
    </CartProvider>
  );
}