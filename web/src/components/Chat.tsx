"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolOrDynamicToolName, isDynamicToolUIPart, isToolUIPart, type UIMessage } from "ai";
import { Loader2, Send, ShieldAlert, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { badgesFor } from "@/lib/guardrail";
import type { User } from "@/lib/api";
import { speakText, stopSpeaking } from "@/lib/speech";
import { ContextBanner } from "./ContextBanner";
import { OrderPreviewCard, type Preview } from "./OrderPreviewCard";
import { OrderTracker } from "./OrderTracker";
import { ToolTrace } from "./ToolTrace";
import { VoiceControls } from "./VoiceControls";

const SUGGESTIONS = [
  "I'm hungry",
  "Order my usual",
  "Something spicy under ₹300",
  "Best rated biryani near me",
  "Bhai 300 ke andar kuch spicy manga de, peanut mat daalna",
];

interface ToolPart { toolCallId: string; state: string; input: unknown; output: any; errorText?: string }
const isTool = (p: UIMessage["parts"][number]): p is UIMessage["parts"][number] & ToolPart => isToolUIPart(p) || isDynamicToolUIPart(p);
const nameOf = (p: ToolPart) => getToolOrDynamicToolName(p as never);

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

export function Chat({ token, user, onActivity }: { token: string; user: User; onActivity: () => void }) {
  const transport = useMemo(
    () => new DefaultChatTransport({ api: "/api/chat", headers: () => ({ Authorization: `Bearer ${token}` }) }),
    [token],
  );
  const { messages, sendMessage, status, error, stop } = useChat({ transport });
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  // Voice: spoken replies are off by default; the mic fills the input and can auto-send.
  const [speakOn, setSpeakOn] = useState(false);
  const [listening, setListening] = useState(false);
  const spokenId = useRef<string | null>(null);
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");

  // Flatten tool calls in order to find the live preview and count guardrail events.
  const tools = messages.flatMap((m) => m.parts.filter(isTool));
  const finished = tools.filter((t) => t.state === "output-available" || t.state === "output-error").length;
  const blocks = tools.filter((t) => badgesFor(nameOf(t), t.output).some((b) => b.tone === "amber")).length;

  const lastPreviewIdx = tools.map((t, i) => (nameOf(t) === "preview_order" && t.output?.ok ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  const placedAfterPreview = tools.some((t, i) => i > lastPreviewIdx && nameOf(t) === "place_order" && t.output?.ok);
  const activePreviewId = lastPreviewIdx >= 0 && !placedAfterPreview ? tools[lastPreviewIdx].toolCallId : null;

  useEffect(() => { onActivity(); }, [finished, status === "ready"]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, status]);

  // Read the finished assistant turn aloud (markdown and emoji are stripped in speakText).
  useEffect(() => {
    if (!speakOn || status !== "ready" || !lastAssistant || spokenId.current === lastAssistant.id) return;
    spokenId.current = lastAssistant.id;
    speakText(lastAssistant.parts.map((p) => (p.type === "text" ? p.text : "")).join(" "));
  }, [speakOn, status, lastAssistant]);

  const toggleSpeak = () => {
    if (speakOn) stopSpeaking();
    else spokenId.current = lastAssistant?.id ?? null; // do not replay what is already on screen
    setSpeakOn((v) => !v);
  };

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    stopSpeaking();
    sendMessage({ text: t });
    setInput("");
  };

  const onTranscript = (text: string, final: boolean, autoSend: boolean) => {
    if (final && autoSend && !busy) send(text);
    else setInput(text);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-2 text-xs text-stone-500">
        <span>Genie chat</span>
        <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${blocks ? "bg-amber-100 text-amber-800" : "bg-green-50 text-green-700"}`}>
          <ShieldAlert size={12} /> {blocks ? `${blocks} guardrail event${blocks > 1 ? "s" : ""}` : "Guardrails active"}
        </span>
      </div>

      <ContextBanner user={user} onPick={send} disabled={busy} />

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md pt-10 text-center">
            <div className="text-5xl">🧞</div>
            <h2 className="mt-2 text-lg font-semibold">Hi{user.name ? `, ${user.name}` : ""}! What are you craving?</h2>
            <p className="mt-1 text-sm text-stone-500">
              I know you are {user.diet}{user.allergens.length ? ` and avoid ${user.allergens.join(", ").replace("_", " ")}` : ""}. I will only suggest what is safe for you.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-sm text-stone-700 hover:border-orange-300 hover:bg-orange-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={m.role === "user" ? "max-w-[85%]" : "w-full max-w-[92%]"}>
              {m.parts.map((p, i) => {
                if (p.type === "text") {
                  if (!p.text.trim()) return null;
                  return (
                    <div
                      key={i}
                      className={`my-1 whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                        m.role === "user" ? "bg-orange-500 text-white" : "border border-stone-200 bg-white text-stone-800"
                      }`}
                    >
                      <Rich text={p.text} />
                    </div>
                  );
                }
                if (!isTool(p)) return null;
                const name = nameOf(p);
                return (
                  <div key={i}>
                    <ToolTrace name={name} state={p.state} input={p.input} output={p.output} errorText={p.errorText} />
                    {name === "preview_order" && p.output?.ok && (
                      <OrderPreviewCard preview={p.output.data as Preview} active={p.toolCallId === activePreviewId && !busy} onReply={send} />
                    )}
                    {name === "place_order" && p.output?.ok && (
                      <OrderTracker orderId={p.output.data.order_id} token={token} onChange={onActivity} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {status === "submitted" && (
          <div className="flex items-center gap-2 text-sm text-stone-400"><Loader2 size={14} className="animate-spin" /> Genie is thinking...</div>
        )}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message || "Something went wrong."}</p>}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-center gap-2 border-t border-stone-200 bg-white p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "Listening... speak now" : "Ask Genie for food, edit your cart, or say yes to confirm..."}
          className="flex-1 rounded-full border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm outline-none focus:border-orange-400 focus:bg-white focus:ring-2 focus:ring-orange-100"
        />
        <VoiceControls onTranscript={onTranscript} speakOn={speakOn} onSpeakToggle={toggleSpeak} disabled={busy} onListeningChange={setListening} />
        {busy ? (
          <button type="button" onClick={() => stop()} className="rounded-full bg-stone-800 p-2.5 text-white" aria-label="Stop"><Square size={16} /></button>
        ) : (
          <button disabled={!input.trim()} className="rounded-full bg-orange-500 p-2.5 text-white hover:bg-orange-600 disabled:opacity-40" aria-label="Send"><Send size={16} /></button>
        )}
      </form>
    </div>
  );
}
