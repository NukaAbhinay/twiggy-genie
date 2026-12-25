"use client";

import { Flame, FlaskConical, Loader2, MessageCircle, Mic, ShoppingBag, Store } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
  { id: "lab", label: "Safety & MCP Lab", short: "Safety Lab", Icon: FlaskConical },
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
  const [agentOpen, setAgentOpen] = useState(false);
  const [comboOpen, setComboOpen] = useState(false);
  const [groupModal, setGroupModal] = useState<{ open: boolean; restaurantId?: string }>({ open: false });
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  // Restore a saved session; drop it if the token is no longer valid.
  useEffect(() => {
    const token = tokenStore.get();
    if (!token) return void setBooting(false);
    api<{ user: User }>("/api/profile", { token })
      .then(({ user }) => setSession({ token, user }))
      .catch(() => tokenStore.clear())
      .finally(() => setBooting(false));
  }, []);

  // One cart fetch shared by the sidebar, the mobile bar, the drawer and every dish card.
  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    api<Cart>("/api/cart", { token }).then(setCart).catch(() => { });
  }, [token, refreshKey]);

  const login = (t: string, user: User) => { tokenStore.set(t); setSession({ token: t, user }); setTab("browse"); };
  const logout = () => { tokenStore.clear(); setSession(null); setCart(null); setProfileOpen(false); setAgentOpen(false); };

  /** Switches to the chat tab and sends a prompt (Browse "Ask Genie", hero pills, Safety Lab traps). */
  const askGenie = useCallback((text: string) => { setPrompt({ id: Date.now(), text }); setTab("chat"); setCartOpen(false); }, []);

  if (booting) return <div className="flex h-dvh items-center justify-center text-stone-400"><Loader2 className="animate-spin" /></div>;
  if (!session) return <AuthScreen onAuth={login} />;

  const { user } = session;
  const itemCount = cart?.item_count ?? 0;
  const checkout = () => askGenie("Check out my cart and show me the bill");
  const sidebar = (
    <>
      <CartPanel token={session.token} cart={cart} onCart={setCart} onCheckout={checkout} onGroup={() => setGroupModal({ open: true, restaurantId: cart?.restaurant?.id })} />
      <TasteDnaCard token={session.token} refreshKey={refreshKey} onReorder={() => askGenie("Order my usual")} />
      <RecentOrders token={session.token} refreshKey={refreshKey} />
    </>
  );

  return (
    <CartProvider value={{ token: session.token, cart, setCart }}>
      <GenieChatProvider token={session.token} userId={user.id}>
        <div className="flex h-dvh w-full flex-col overflow-hidden">
          <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/80 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2.5 md:pb-2.5">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/30"><Flame size={20} fill="currentColor" /></span>
                <span className="text-xl font-extrabold tracking-tight text-orange-500">twiggy</span>
                <span className="hidden rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-orange-700 sm:inline">GENIE</span>
              </div>

              <button onClick={() => setProfileOpen(true)} title="Edit your city, diet and allergens" className="flex max-w-[11rem] items-center gap-1 truncate rounded-full bg-stone-100 px-3 py-1.5 text-sm font-semibold text-stone-800 transition hover:bg-stone-200 sm:max-w-none">
                📍 <span className="truncate">{user.city ?? "Set city"} · {user.diet}</span>
              </button>

              <nav className="order-last -mx-4 flex w-[calc(100%+2rem)] overflow-x-auto px-4 md:order-none md:mx-0 md:w-auto md:flex-1 md:justify-center md:overflow-visible md:px-0" aria-label="Sections">
                <div className="flex w-full gap-1 md:w-auto md:rounded-full md:bg-stone-100 md:p-1">
                  {TABS.map(({ id, label, short, Icon }) => (
                    <button
                      key={id} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}
                      className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-bold transition md:flex-none md:rounded-full md:border-b-0 md:px-4 md:py-1.5 ${tab === id ? "border-orange-500 text-orange-600 md:bg-white md:shadow-sm" : "border-transparent text-stone-500 hover:text-stone-800"
                        }`}
                    >
                      <Icon size={15} />
                      <span className="md:hidden">{short}</span>
                      <span className="hidden md:inline">{label}</span>
                    </button>
                  ))}
                </div>
              </nav>

              <div className="ml-auto flex items-center gap-2 pb-1 md:ml-0 md:pb-0">
                <button onClick={() => setAgentOpen(true)} className="agent-btn flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-2 text-sm font-extrabold text-white shadow-lg shadow-orange-500/30" aria-label="Open voice Agent Mode">
                  <Mic size={15} /> <span className="hidden sm:inline">Agent Mode</span><span className="sm:hidden">Agent</span>
                </button>
                <button onClick={() => setCartOpen(true)} className="relative rounded-full border border-stone-200 bg-white p-2 text-stone-600 hover:bg-stone-50 lg:hidden" aria-label="Open cart">
                  <ShoppingBag size={16} />
                  {itemCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">{itemCount}</span>}
                </button>
                <button onClick={() => setProfileOpen(true)} className="grid h-9 w-9 place-items-center rounded-full bg-stone-900 text-sm font-extrabold uppercase text-white hover:bg-stone-700" aria-label="Open profile">
                  {(user.name ?? user.email ?? "G").charAt(0)}
                </button>
              </div>
            </div>
          </header>

          <main className={`min-h-0 min-w-0 flex-1 overflow-hidden ${tab !== "lab" ? "lg:grid lg:grid-cols-[minmax(0,1fr)_380px]" : ""} ${itemCount > 0 ? "pb-20 lg:pb-0" : ""}`}>
            <div className={`h-full min-h-0 min-w-0 overflow-hidden ${tab !== "lab" ? "lg:border-r lg:border-stone-200" : ""}`}>
              {/* Chat stays mounted across tab switches so a streaming reply and the conversation are never lost. */}
              <div className={tab === "chat" ? "h-full" : "hidden"}>
                <Chat token={session.token} user={user} onActivity={refresh} incoming={prompt} onCombo={() => setComboOpen(true)} />
              </div>
              {tab === "browse" && <BrowseTab token={session.token} user={user} onCart={refresh} onAskGenie={askGenie} onCombo={() => setComboOpen(true)} onGroup={(id) => setGroupModal({ open: true, restaurantId: id })} cartCount={itemCount} onOpenCart={() => { if (window.innerWidth < 1024) setCartOpen(true); }} />}
              {tab === "lab" && <LabTab token={session.token} user={user} onAttack={askGenie} />}
            </div>
            {tab !== "lab" && <aside className="hidden min-h-0 min-w-0 space-y-4 overflow-y-auto bg-stone-50 p-4 lg:block">{sidebar}</aside>}
          </main>

          {/* floating orb: quick way into Agent Mode on phones */}
          {!agentOpen && tab !== "lab" && (
            <button
              onClick={() => setAgentOpen(true)} aria-label="Open voice Agent Mode"
              className={`fixed right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-[#09090E] text-2xl shadow-2xl ring-2 ring-orange-500 lg:hidden ${itemCount > 0 ? "bottom-44" : "bottom-24"}`}
            >
              <span className="absolute inset-0 animate-ping rounded-full ring-2 ring-orange-400/60" />
              🎙️
            </button>
          )}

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
