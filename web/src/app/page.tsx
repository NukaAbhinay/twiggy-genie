"use client";

import { Flame, FlaskConical, Loader2, MessageCircle, Mic, ShoppingBag, Store } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { api, tokenStore, type Cart, type User } from "@/lib/api";
import { CartProvider } from "@/lib/cartContext";
import { GenieChatProvider } from "@/lib/genieChat";

type Tab = "browse" | "chat" | "lab";
const TABS = [
  { id: "browse", label: "Browse", short: "Browse", Icon: Store },
  { id: "chat", label: "Genie Chat", short: "Genie", Icon: MessageCircle },
  { id: "lab", label: "Safety & MCP Lab", short: "Lab", Icon: FlaskConical },
] as const;

export default function Home() {
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);
  const [booting, setBooting] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("browse");
  const [prompt, setPrompt] = useState<{ id: number; text: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartFlash, setCartFlash] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [comboOpen, setComboOpen] = useState(false);
  const [groupModal, setGroupModal] = useState<{ open: boolean; restaurantId?: string }>({ open: false });
  const sidebarRef = useRef<HTMLElement>(null);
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

  const openCart = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setCartOpen(true);
    } else {
      sidebarRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      setCartFlash(true);
      setTimeout(() => setCartFlash(false), 1200);
    }
  }, []);

  if (booting) return <div className="flex h-dvh items-center justify-center text-stone-400"><Loader2 className="animate-spin" /></div>;
  if (!session) return <AuthScreen onAuth={login} />;

  const { user } = session;
  const itemCount = cart?.item_count ?? 0;
  const checkout = () => askGenie("Check out my cart and show me the bill");
  const sidebar = (
    <>
      <div className={cartFlash ? "rounded-2xl ring-2 ring-[#FC8019] ring-offset-2 transition" : "transition"}>
        <CartPanel token={session.token} cart={cart} onCart={setCart} onCheckout={checkout} onGroup={() => setGroupModal({ open: true, restaurantId: cart?.restaurant?.id })} />
      </div>
      <TasteDnaCard token={session.token} refreshKey={refreshKey} onReorder={() => askGenie("Order my usual")} />
      <RecentOrders token={session.token} refreshKey={refreshKey} />
    </>
  );

  return (
    <CartProvider value={{ token: session.token, cart, setCart }}>
      <GenieChatProvider token={session.token} userId={user.id}>
        <div className="flex h-dvh w-full flex-col overflow-hidden">
          <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-2 px-3 py-2 md:px-4 md:py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#FC8019] text-white shadow-md shadow-orange-500/30 md:h-9 md:w-9">
                  <Flame size={18} fill="currentColor" />
                </span>
                <span className="text-lg font-extrabold tracking-tight text-[#FC8019] md:text-xl">twiggy</span>
                <span className="hidden rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-orange-700 sm:inline">GENIE</span>
                <button
                  onClick={() => setProfileOpen(true)}
                  title="Edit your city, diet and allergens"
                  className="hidden items-center gap-1 truncate rounded-full bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-200 lg:flex"
                >
                  <span className="truncate">{user.city ?? "Set city"} {"\u00B7"} {user.diet}</span>
                </button>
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
                  <Mic size={14} /> <span className="hidden sm:inline">Agent Mode</span><span className="sm:hidden">Agent</span>
                </button>
                <button
                  onClick={() => setCartOpen(true)}
                  className="relative rounded-full border border-stone-200 bg-white p-2 text-stone-700 hover:bg-stone-50 lg:hidden"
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

            {/* Compact 3-column mobile nav bar (never overflows even at 280px width) */}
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

          <main className={`min-h-0 min-w-0 flex-1 overflow-hidden ${tab !== "lab" ? "lg:grid lg:grid-cols-[minmax(0,1fr)_380px]" : ""} ${itemCount > 0 ? "pb-20 lg:pb-0" : ""}`}>
            <div className={`h-full min-h-0 min-w-0 overflow-hidden ${tab !== "lab" ? "lg:border-r lg:border-stone-200" : ""}`}>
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
            {tab !== "lab" && (
              <aside ref={sidebarRef} className="hidden min-h-0 min-w-0 space-y-4 overflow-y-auto bg-stone-50 p-4 lg:block">
                {sidebar}
              </aside>
            )}
          </main>

          <ActiveOrderPill token={session.token} refreshKey={refreshKey} onOrderChange={refresh} hasCartBar={itemCount > 0} />
          <CartBar cart={cart} onOpen={() => setCartOpen(true)} />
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