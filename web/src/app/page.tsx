"use client";

import { Loader2, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { CartPanel } from "@/components/CartPanel";
import { Chat } from "@/components/Chat";
import { ProfileDrawer } from "@/components/ProfileDrawer";
import { RecentOrders } from "@/components/RecentOrders";
import { allergenLabel, api, tokenStore, type User } from "@/lib/api";

export default function Home() {
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);
  const [booting, setBooting] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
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

  const login = (token: string, user: User) => { tokenStore.set(token); setSession({ token, user }); };
  const logout = () => { tokenStore.clear(); setSession(null); setProfileOpen(false); };

  if (booting) return <div className="flex h-full items-center justify-center text-stone-400"><Loader2 className="animate-spin" /></div>;
  if (!session) return <AuthScreen onAuth={login} />;

  const { token, user } = session;
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-2xl">🧞</span>
          <span className="font-bold">Twiggy Genie</span>
        </div>
        <button onClick={() => setProfileOpen(true)} className="flex items-center gap-2 rounded-full border border-stone-200 px-3 py-1.5 text-sm hover:bg-stone-50">
          <UserRound size={15} />
          <span className="hidden sm:inline">{user.name ?? user.email ?? "Guest"}</span>
          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">{user.diet}</span>
          {user.allergens.map((a) => (
            <span key={a} className="hidden rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium capitalize text-amber-800 sm:inline">no {allergenLabel(a)}</span>
          ))}
          <span className="hidden text-xs text-stone-500 md:inline">{user.city}</span>
        </button>
      </header>

      <main className="grid min-h-0 flex-1 lg:grid-cols-[1fr_380px]">
        <div className="min-h-0 border-stone-200 lg:border-r">
          <Chat key={token} token={token} user={user} onActivity={refresh} />
        </div>
        <aside className="hidden min-h-0 space-y-4 overflow-y-auto bg-stone-50 p-4 lg:block">
          <CartPanel token={token} refreshKey={refreshKey} />
          <RecentOrders token={token} refreshKey={refreshKey} />
        </aside>
      </main>

      <ProfileDrawer
        open={profileOpen} user={user} token={token}
        onClose={() => setProfileOpen(false)} onSaved={(u) => setSession({ token, user: u })} onLogout={logout}
      />
    </div>
  );
}
