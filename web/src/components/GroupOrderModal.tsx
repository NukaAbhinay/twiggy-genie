"use client";

import { Check, Copy, Loader2, Share2, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Cart, type GroupView } from "@/lib/api";

interface MergeResponse {
  cart: Cart;
  merged_items: number;
  skipped: { dish_id: string; code: string; message: string }[];
}

const POLL_MS = 4000;

/**
 * Host view of a group order: a shareable link, live friends' picks with a per-person split, and a one-tap merge
 * into the host's own cart. Friends need no account; the host still previews and confirms through Genie.
 */
export function GroupOrderModal({ open, restaurantId, token, userId, onClose, onMerged }: {
  open: boolean; restaurantId?: string; token: string; userId: string; onClose: () => void; onMerged: (cart: Cart) => void;
}) {
  const [group, setGroup] = useState<GroupView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [merging, setMerging] = useState(false);
  const [partial, setPartial] = useState<MergeResponse | null>(null);
  const storageKey = `twiggy_group_${userId}`;

  // Resume this host's open group for the same restaurant, otherwise create a new one.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setGroup(null); setError(null); setPartial(null);
    (async () => {
      try {
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
          try {
            const g = await api<GroupView>(`/api/group/${saved}`);
            if (g.status === "OPEN" && (!restaurantId || g.restaurant.id === restaurantId)) { if (alive) setGroup(g); return; }
          } catch { /* stale code: fall through and create a fresh group */ }
        }
        const g = await api<GroupView>("/api/group", { token, method: "POST", body: restaurantId ? { restaurant_id: restaurantId } : {} });
        window.localStorage.setItem(storageKey, g.code);
        if (alive) setGroup(g);
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => { alive = false; };
  }, [open, restaurantId, token, storageKey]);

  // Live updates: poll friends' picks every 4 seconds while the group is open.
  const code = group?.code;
  const status = group?.status;
  useEffect(() => {
    if (!open || !code || status !== "OPEN") return;
    const t = setInterval(() => { api<GroupView>(`/api/group/${code}`).then(setGroup).catch(() => {}); }, POLL_MS);
    return () => clearInterval(t);
  }, [open, code, status]);

  if (!open) return null;

  const link = group ? `${window.location.origin}/group/${group.code}` : "";
  const hasItems = !!group && group.items.length > 0;

  async function copy() {
    try { await navigator.clipboard.writeText(link); } catch {
      const ta = document.createElement("textarea");
      ta.value = link; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function merge() {
    if (!group) return;
    setMerging(true);
    setError(null);
    try {
      const res = await api<MergeResponse>(`/api/group/${group.code}/merge`, { token, method: "POST" });
      window.localStorage.removeItem(storageKey);
      if (res.skipped.length) setPartial(res); else onMerged(res.cart);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMerging(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Group order">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="sheet-up relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#1c1c1c] to-[#7c2d12] px-5 py-4 text-white">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><Users size={18} className="text-orange-300" /> Group order</h2>
            {group && <p className="truncate text-xs text-white/70">{group.restaurant.name} · code {group.code}</p>}
          </div>
          <button onClick={onClose} className="rounded-full bg-white/15 p-1.5 hover:bg-white/25" aria-label="Close"><X size={16} /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {!group && !error && <div className="flex justify-center py-10 text-stone-400"><Loader2 className="animate-spin" /></div>}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          {group && (
            <>
              <div>
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-stone-500">Share this link with your friends</p>
                <div className="flex gap-2">
                  <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-700" aria-label="Group link" />
                  <button onClick={copy} className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold text-white transition ${copied ? "bg-green-600" : "bg-orange-500 hover:bg-orange-600"}`}>
                    {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
                  </button>
                  {typeof navigator !== "undefined" && "share" in navigator && (
                    <button onClick={() => navigator.share({ title: "Join my Twiggy group order", url: link }).catch(() => {})} className="shrink-0 rounded-xl border border-stone-200 p-2.5 text-stone-600 hover:bg-stone-50" aria-label="Share"><Share2 size={16} /></button>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-stone-400">Friends open it on any device, no login needed. Anything that does not fit your diet or allergies is blocked for them automatically.</p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Everyone's picks</p>
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500">
                    <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" /></span>
                    Live · updates every 4s
                  </span>
                </div>

                {!hasItems ? (
                  <p className="rounded-xl border border-dashed border-stone-300 px-4 py-6 text-center text-sm text-stone-400">Nobody has added anything yet. Send the link!</p>
                ) : (
                  <ul className="space-y-2">
                    {group.guests.map((g) => (
                      <li key={g.guest_name} className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5">
                        <div className="flex items-center justify-between text-sm font-bold text-stone-900">
                          <span>{g.guest_name}</span><span className="tabular-nums">₹{g.subtotal_inr}</span>
                        </div>
                        <ul className="mt-1 space-y-0.5 text-xs text-stone-600">
                          {g.items.map((i) => <li key={i.dish_id} className="flex justify-between"><span>{i.qty} × {i.name}</span><span className="tabular-nums">₹{i.line_total}</span></li>)}
                        </ul>
                      </li>
                    ))}
                    <li className="flex items-center justify-between rounded-xl bg-orange-50 px-3 py-2.5 text-sm font-extrabold text-orange-800">
                      <span>Grand total · {group.guest_count} {group.guest_count === 1 ? "person" : "people"}</span><span className="tabular-nums">₹{group.total_inr}</span>
                    </li>
                  </ul>
                )}
              </div>

              {partial && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-bold">Merged {partial.merged_items} item{partial.merged_items === 1 ? "" : "s"}, but some could not be added:</p>
                  <ul className="mt-1 list-disc pl-5 text-xs">{partial.skipped.map((s) => <li key={s.dish_id}>{s.message}</li>)}</ul>
                  <button onClick={() => onMerged(partial.cart)} className="mt-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700">Continue to Genie</button>
                </div>
              )}
            </>
          )}
        </div>

        {group && !partial && (
          <div className="border-t border-stone-200 bg-stone-50 p-4">
            <button
              onClick={merge} disabled={!hasItems || merging}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {merging && <Loader2 size={16} className="animate-spin" />} Merge into my cart
            </button>
            <p className="mt-1.5 text-center text-[11px] text-stone-400">Adds everyone's items to your cart and opens Genie to show the bill. Nothing is ordered until you say yes.</p>
          </div>
        )}
      </div>
    </div>
  );
}
