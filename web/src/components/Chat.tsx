"use client";

import { Loader2, Plus, RotateCcw, Send, ShieldAlert, Sparkles, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type MenuData, type OrderView, type SearchData, type User } from "@/lib/api";
import { isTool, nameOf, useGenieChat } from "@/lib/genieChat";
import { badgesFor } from "@/lib/guardrail";
import { speakText, stopSpeaking } from "@/lib/speech";
import { DishCards, RestaurantCards } from "./ChatCards";
import { ContextBanner } from "./ContextBanner";
import { OrderPreviewCard, type Preview } from "./OrderPreviewCard";
import { OrderTracker } from "./OrderTracker";
import { ToolTrace } from "./ToolTrace";
import { VoiceControls } from "./VoiceControls";

/** Minimal inline formatting for model text: **bold** and line breaks. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((s, i) =>
        s.startsWith("**") && s.endsWith("**") ? <strong key={i}>{s.slice(2, -2)}</strong> : <span key={i}>{s}</span>,
      )}
    </>
  );
}

/** Extract user message text reliably across AI SDK UIMessage shapes. */
function extractUserText(m: { parts?: Array<{ type: string; text?: string }>; content?: unknown }): string {
  const fromParts = (m.parts ?? [])
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (fromParts) return fromParts;
  return typeof m.content === "string" ? m.content.trim() : "";
}

export function Chat({ token, user, onActivity, incoming, onCombo }: {
  token: string; user: User; onActivity: () => void; incoming?: { id: number; text: string } | null; onCombo?: () => void;
}) {
  const { messages, sendMessage, status, error, stop, regenerate, newChat } = useGenieChat();
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;

  const [speakOn, setSpeakOn] = useState(false);
  const [listening, setListening] = useState(false);
  const spokenId = useRef<string | null>(null);
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");

  const tools = messages.flatMap((m) => (m.parts ?? []).filter(isTool));
  const finished = tools.filter((t) => t.state === "output-available" || t.state === "output-error").length;
  const blocks = tools.filter((t) => badgesFor(nameOf(t), t.output).some((b) => b.tone === "amber")).length;

  const lastPreviewIdx = tools.map((t, i) => (nameOf(t) === "preview_order" && t.output?.ok ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  const placedAfterPreview = tools.some((t, i) => i > lastPreviewIdx && nameOf(t) === "place_order" && t.output?.ok);
  const activePreviewId = lastPreviewIdx >= 0 && !placedAfterPreview ? tools[lastPreviewIdx].toolCallId : null;

  useEffect(() => { onActivity(); }, [finished, status === "ready"]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, status]);

  const [usual, setUsual] = useState<string | null>(null);
  useEffect(() => {
    if (!empty) return;
    let alive = true;
    api<OrderView[]>("/api/orders", { token })
      .then((orders) => {
        const counts = new Map<string, { name: string; n: number }>();
        for (const o of orders) {
          if (o.status === "CANCELLED") continue;
          for (const i of o.items) counts.set(i.dish_id, { name: i.name, n: (counts.get(i.dish_id)?.n ?? 0) + 1 });
        }
        const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
        if (alive) setUsual(top?.name ?? null);
      })
      .catch(() => { });
    return () => { alive = false; };
  }, [token, empty]);

  useEffect(() => {
    if (!speakOn || status !== "ready" || !lastAssistant || spokenId.current === lastAssistant.id) return;
    spokenId.current = lastAssistant.id;
    speakText((lastAssistant.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join(" "));
  }, [speakOn, status, lastAssistant]);

  const toggleSpeak = () => {
    if (speakOn) stopSpeaking();
    else spokenId.current = lastAssistant?.id ?? null;
    setSpeakOn((v) => !v);
  };

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    stopSpeaking();
    sendMessage({ text: t });
    setInput("");
  };

  const handledIncoming = useRef<number | null>(null);
  useEffect(() => {
    if (!incoming || incoming.id === handledIncoming.current || busy) return;
    handledIncoming.current = incoming.id;
    send(incoming.text);
  }, [incoming, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    stopSpeaking();
    newChat();
    spokenId.current = null;
    setInput("");
  };

  const onTranscript = (text: string, final: boolean, autoSend: boolean) => {
    if (final && autoSend && !busy) send(text);
    else setInput(text);
  };

  const chips = [
    { label: "I'm hungry", text: "I'm hungry" },
    ...(usual ? [{ label: `Order my usual (${usual})`, text: "Order my usual" }] : []),
    { label: "Something spicy under \u20B9300", text: "Something spicy under \u20B9300" },
    { label: "Best rated biryani near me", text: "Best rated biryani near me" },
    { label: "Bhai 300 ke andar kuch spicy manga de, peanut mat daalna", text: "Bhai 300 ke andar kuch spicy manga de, peanut mat daalna" },
  ];

  return (
    <div className="flex h-full min-h-0 min-w-0 w-full flex-col overflow-hidden bg-stone-50">
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2 text-xs text-stone-500">
        <span className="flex items-center gap-2 font-semibold text-stone-700">
          Genie chat
          {onCombo && (
            <button onClick={onCombo} className="flex items-center gap-1 rounded-full bg-orange-500 px-2.5 py-0.5 font-bold text-white shadow-sm hover:bg-orange-600">
              <Sparkles size={12} /> Build a Meal Combo
            </button>
          )}
          {!empty && (
            <button onClick={reset} className="flex items-center gap-1 rounded-full border border-stone-200 px-2 py-0.5 font-medium text-stone-600 hover:border-orange-300 hover:text-orange-600">
              <Plus size={12} /> New chat
            </button>
          )}
        </span>
        <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${blocks ? "bg-amber-100 text-amber-800" : "bg-green-50 text-green-700"}`}>
          <ShieldAlert size={12} /> {blocks ? `${blocks} guardrail event${blocks > 1 ? "s" : ""}` : "Guardrails active"}
        </span>
      </div>

      <ContextBanner user={user} onPick={send} disabled={busy} />

      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-5">
        {empty && (
          <div className="mx-auto max-w-md pt-8 text-center">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-[#FC8019] text-white shadow-xl shadow-orange-500/30">
              <Sparkles size={36} />
            </div>
            <h2 className="mt-4 text-xl font-extrabold text-stone-900">Hi{user.name ? `, ${user.name}` : ""}! What are you craving?</h2>
            <p className="mt-1 text-sm text-stone-500">
              I know you are {user.diet}{user.allergens.length ? ` and avoid ${user.allergens.join(", ").replace("_", " ")}` : ""}. I will only suggest what is safe for you.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {chips.map((c) => (
                <button key={c.label} onClick={() => send(c.text)} className="rounded-full border border-stone-200 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-50">
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          if (m.role === "user") {
            const text = extractUserText(m as { parts?: Array<{ type: string; text?: string }>; content?: unknown });
            if (!text) return null;
            return (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%]">
                  <div className="my-1 ml-auto w-fit whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#FC8019] px-4 py-2.5 text-sm font-medium leading-relaxed text-white shadow-md shadow-orange-500/20">
                    <Rich text={text} />
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div key={m.id} className="flex justify-start">
              <div className="min-w-0 w-full max-w-[94%]">
                {(m.parts ?? []).map((p, i) => {
                  if (p.type === "text") {
                    if (!p.text.trim()) return null;
                    return (
                      <div key={i} className="my-1 flex items-end gap-2">
                        <span className="mb-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-orange-100 text-xs font-extrabold text-orange-700">G</span>
                        <div className="whitespace-pre-wrap rounded-2xl rounded-bl-md border border-stone-200 bg-white px-4 py-2.5 text-sm leading-relaxed text-stone-800 shadow-sm">
                          <Rich text={p.text} />
                        </div>
                      </div>
                    );
                  }
                  if (!isTool(p)) return null;
                  const name = nameOf(p);
                  const ok = p.output?.ok === true;
                  return (
                    <div key={i}>
                      {name === "search_restaurants" && ok && <RestaurantCards data={p.output.data as SearchData} onAsk={send} />}
                      {name === "get_menu" && ok && <DishCards data={p.output.data as MenuData} user={user} onAdded={() => onActivity()} />}
                      <ToolTrace name={name} state={p.state} input={p.input} output={p.output} errorText={p.errorText} />
                      {name === "preview_order" && ok && (
                        <OrderPreviewCard
                          preview={p.output.data as Preview}
                          active={p.toolCallId === activePreviewId && !busy && Date.parse((p.output.data as Preview).expires_at) > Date.now()}
                          onReply={send}
                        />
                      )}
                      {name === "place_order" && ok && (
                        <OrderTracker orderId={p.output.data.order_id} token={token} onChange={onActivity} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {status === "submitted" && (
          <div className="flex items-center gap-2 text-sm text-stone-500"><Loader2 size={14} className="animate-spin" /> Genie is thinking...</div>
        )}
        {error && (
          <div className="flex items-start gap-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            <span className="flex-1">{error.message || "Something went wrong."}</span>
            <button onClick={() => regenerate()} className="flex shrink-0 items-center gap-1 rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700">
              <RotateCcw size={12} /> Retry
            </button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-center gap-2 border-t border-stone-200 bg-white p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "Listening... speak now" : "Ask Genie for food, edit your cart, or say yes to confirm..."}
          className="min-w-0 flex-1 rounded-full border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 outline-none focus:border-orange-400 focus:bg-white focus:ring-2 focus:ring-orange-100"
        />
        <VoiceControls onTranscript={onTranscript} speakOn={speakOn} onSpeakToggle={toggleSpeak} disabled={busy} onListeningChange={setListening} />
        {busy ? (
          <button type="button" onClick={() => stop()} className="rounded-full bg-stone-800 p-2.5 text-white" aria-label="Stop"><Square size={16} /></button>
        ) : (
          <button disabled={!input.trim()} className="rounded-full bg-[#FC8019] p-2.5 text-white shadow-md shadow-orange-500/25 hover:bg-orange-600 disabled:opacity-40" aria-label="Send"><Send size={16} /></button>
        )}
      </form>
    </div>
  );
}