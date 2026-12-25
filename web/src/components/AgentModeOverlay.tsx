"use client";

import { Check, Lock, Mic, MicOff, ShoppingBag, Square, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { allergenLabel, type User } from "@/lib/api";
import { useCartCtx } from "@/lib/cartContext";
import { isTool, nameOf, useGenieChat, type ToolPart } from "@/lib/genieChat";
import { badgesFor } from "@/lib/guardrail";
import { getRecognitionCtor, speakAsync, stopSpeaking, stripForSpeech, type Recognition } from "@/lib/speech";
import type { Preview } from "./OrderPreviewCard";

type Phase = "listening" | "thinking" | "speaking" | "paused";

const STATE_LABEL: Record<Phase, string> = {
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Genie is speaking",
  paused: "Mic muted",
};

interface StatusPill { key: string; label: string; tone: "run" | "ok" | "block" }

function describe(p: ToolPart, user: User): StatusPill[] {
  const name = nameOf(p);
  const inp = (p.input ?? {}) as Record<string, any>;
  const out = p.output;
  const done = p.state === "output-available" || p.state === "output-error";

  if (done && out?.ok === false) {
    const code = out.error?.code as string | undefined;
    const hit: string[] = out.error?.details?.conflicting_allergens ?? user.allergens;
    const label =
      code === "ALLERGEN_CONFLICT" ? `Guardrail blocked ${hit.map(allergenLabel).join(", ")} allergen`
      : code === "DIET_VIOLATION" ? `Guardrail blocked: not ${user.diet}`
      : code === "RESTAURANT_CLOSED" ? "Guardrail blocked: restaurant is closed"
      : badgesFor(name, out)[0]?.label ?? `${name} was refused`;
    return [{ key: p.toolCallId, label: `\u{1F6E1}\uFE0F ${label}`, tone: "block" }];
  }

  const labels: Record<string, [string, string]> = {
    search_restaurants: [`\u{1F50D} Searching ${inp.city ?? user.city ?? "nearby"} ${inp.diet ?? user.diet} spots`, `\u{1F50D} Found ${out?.data?.restaurants?.length ?? 0} restaurants`],
    get_menu: ["\u{1F4D6} Reading the menu", "\u{1F4D6} Menu loaded"],
    add_to_cart: ["\u{1F6D2} Adding to your cart", "\u{1F6D2} Added to cart"],
    view_cart: ["\u{1F9FA} Checking your cart", "\u{1F9FA} Cart checked"],
    preview_order: ["\u{1F9FE} Generating cart preview", "\u{1F9FE} Cart preview ready"],
    place_order: ["\u2705 Placing your order", "\u2705 Order placed"],
    track_order: ["\u{1F4CD} Tracking your order", "\u{1F4CD} Status ready"],
    cancel_order: ["\u{1F6AB} Cancelling the order", "\u{1F6AB} Order cancelled"],
  };
  const [running, finished] = labels[name] ?? [`\u2699\uFE0F ${name}`, `\u2699\uFE0F ${name}`];
  const pills: StatusPill[] = [{ key: p.toolCallId, label: done ? finished : running, tone: done ? "ok" : "run" }];
  if (done && out?.data?.security_notice?.injection_detected) {
    pills.push({ key: `${p.toolCallId}-s`, label: "\u{1F6E1}\uFE0F Prompt injection sanitized", tone: "block" });
  }
  return pills;
}

const PILL_STYLE = {
  run: "border-amber-300/40 bg-amber-300/10 text-amber-100",
  ok: "border-white/15 bg-white/10 text-white/90",
  block: "border-amber-400/60 bg-amber-400/15 text-amber-200",
} as const;

function finalAssistantText(messages: ReturnType<typeof useGenieChat>["messages"]): string {
  const lastUser = messages.map((m) => m.role).lastIndexOf("user");
  const parts = messages.slice(lastUser + 1).filter((m) => m.role === "assistant").flatMap((m) => m.parts);
  const lastTool = parts.map((p) => isTool(p)).lastIndexOf(true);
  return parts.slice(lastTool + 1).map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();
}

export function AgentModeOverlay({ user, onExit }: { user: User; onExit: (hadActivity: boolean) => void }) {
  const { messages, sendMessage, status, stop } = useGenieChat();
  const { cart } = useCartCtx();

  const [supported] = useState(() => getRecognitionCtor() !== null);
  const [repliesMuted, setRepliesMuted] = useState<boolean>(() => {
    try { return localStorage.getItem("twiggy_voice_replies_muted") === "1"; } catch { return false; }
  });
  const [phase, setPhaseState] = useState<Phase>(supported ? "speaking" : "paused");
  const [muted, setMuted] = useState(false);
  const [interim, setInterim] = useState("");
  const [heard, setHeard] = useState("");
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [audioOk, setAudioOk] = useState(true);

  const phaseRef = useRef<Phase>(phase);
  const mutedRef = useRef(false);
  const repliesMutedRef = useRef(repliesMuted);
  repliesMutedRef.current = repliesMuted;
  const mounted = useRef(true);
  const recRef = useRef<Recognition | null>(null);
  const transcript = useRef("");
  const speakSeq = useRef(0);
  const sawBusy = useRef(false);
  const sentRef = useRef(false);
  const orbRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<() => void>(() => {});
  const submitRef = useRef<(t: string) => void>(() => {});
  const resumeRef = useRef<() => void>(() => {});
  const sendRef = useRef(sendMessage);
  sendRef.current = sendMessage;

  const setPhase = useCallback((p: Phase) => { phaseRef.current = p; setPhaseState(p); }, []);

  const startListening = useCallback(() => {
    if (!mounted.current || mutedRef.current || recRef.current) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    stopSpeaking();
    setError(null);
    setInterim("");
    transcript.current = "";

    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      transcript.current = text.trim();
      setInterim(transcript.current);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setError("Microphone access is blocked. Allow it in the browser address bar, then tap the mic.");
        mutedRef.current = true; setMuted(true); setPhase("paused");
      } else if (e.error === "network") setError("Speech recognition needs an internet connection.");
      else if (e.error === "audio-capture") setError("No microphone found.");
    };
    rec.onend = () => {
      recRef.current = null;
      if (!mounted.current || phaseRef.current !== "listening") return;
      const text = transcript.current.trim();
      transcript.current = "";
      if (text) submitRef.current(text);
      else setTimeout(() => { if (mounted.current && phaseRef.current === "listening" && !mutedRef.current) startRef.current(); }, 250);
    };
    recRef.current = rec;
    setPhase("listening");
    try { rec.start(); } catch { recRef.current = null; }
  }, [setPhase]);
  startRef.current = startListening;
  resumeRef.current = () => (mutedRef.current ? setPhase("paused") : startRef.current());

  const submit = useCallback((text: string) => {
    sentRef.current = true;
    sawBusy.current = false;
    setHeard(text);
    setInterim("");
    setCaption("");
    setPhase("thinking");
    sendRef.current({ text }, { body: { voiceMode: true } });
  }, [setPhase]);
  submitRef.current = submit;

  const speakReply = useCallback((text: string) => {
    const seq = ++speakSeq.current;
    const clean = text.trim();
    if (!clean) return resumeRef.current();
    setCaption(clean);
    if (repliesMutedRef.current) {
      // Silent replies mode: skip spoken TTS and resume listening right away
      return resumeRef.current();
    }
    setPhase("speaking");
    void speakAsync(clean).then(() => {
      if (seq === speakSeq.current && mounted.current && phaseRef.current === "speaking") resumeRef.current();
    });
  }, [setPhase]);

  useEffect(() => {
    if (phase !== "thinking") return;
    if (status === "submitted" || status === "streaming") { sawBusy.current = true; return; }
    if (!sawBusy.current) return;
    sawBusy.current = false;
    if (status === "error") return speakReply("Sorry, something went wrong. Please try again.");
    speakReply(finalAssistantText(messages));
  }, [status, phase, messages, speakReply]);

  useEffect(() => {
    mounted.current = true;
    if (supported) {
      const seq = ++speakSeq.current;
      const first = user.name?.split(" ")[0];
      const greeting = `Hi${first ? ` ${first}` : ""}! What are you craving?`;
      setCaption(greeting);
      if (repliesMutedRef.current) {
        resumeRef.current();
      } else {
        void speakAsync(greeting).then(() => {
          if (seq === speakSeq.current && mounted.current && phaseRef.current === "speaking") resumeRef.current();
        });
      }
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onExit(sentRef.current); };
    window.addEventListener("keydown", onKey);
    return () => {
      mounted.current = false;
      speakSeq.current++;
      window.removeEventListener("keydown", onKey);
      recRef.current?.abort();
      stopSpeaking();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        let level = 0;
        const tick = () => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
          const target = phaseRef.current === "listening" && !mutedRef.current ? Math.min(1, Math.sqrt(sum / buf.length) * 5) : 0;
          level += (target - level) * 0.3;
          orbRef.current?.style.setProperty("--level", level.toFixed(3));
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setAudioOk(false);
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
    };
  }, []);

  const toggleMute = () => {
    if (mutedRef.current) {
      mutedRef.current = false; setMuted(false); setError(null);
      if (phaseRef.current === "paused") startRef.current();
    } else {
      mutedRef.current = true; setMuted(true);
      if (phaseRef.current === "listening") { setPhase("paused"); recRef.current?.abort(); }
    }
  };

  const toggleRepliesMute = () => {
    const next = !repliesMutedRef.current;
    repliesMutedRef.current = next;
    setRepliesMuted(next);
    try { localStorage.setItem("twiggy_voice_replies_muted", next ? "1" : "0"); } catch {}
    if (next && phaseRef.current === "speaking") {
      stopSpeaking();
      resumeRef.current();
    }
  };

  const interrupt = () => {
    if (phaseRef.current === "speaking") stopSpeaking();
    else if (phaseRef.current === "thinking") { speakSeq.current++; stop(); sawBusy.current = false; resumeRef.current(); }
  };

  const onOrb = () => {
    const p = phaseRef.current;
    if (p === "listening") recRef.current?.stop();
    else if (p === "paused") toggleMute();
    else interrupt();
  };

  const tools = messages.flatMap((m) => m.parts.filter(isTool));
  const lastUserIdx = messages.map((m) => m.role).lastIndexOf("user");
  const turnTools = messages.slice(lastUserIdx + 1).flatMap((m) => m.parts.filter(isTool));
  const pills = turnTools.flatMap((t) => describe(t, user)).slice(-4);

  const lastPreviewIdx = tools.map((t, i) => (nameOf(t) === "preview_order" && t.output?.ok ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  const placedAfter = tools.some((t, i) => i > lastPreviewIdx && nameOf(t) === "place_order" && t.output?.ok);
  const previewOut = lastPreviewIdx >= 0 && !placedAfter ? (tools[lastPreviewIdx].output.data as Preview) : null;
  const preview = previewOut && Date.parse(previewOut.expires_at) > Date.now() ? previewOut : null;
  const placed = turnTools.find((t) => nameOf(t) === "place_order" && t.output?.ok)?.output.data as { order_id: string; total_inr: number; eta_minutes: number } | undefined;
  const busy = status === "submitted" || status === "streaming";
  const hasCard = !!(preview || placed);

  const captionText =
    phase === "listening" ? interim || (caption && repliesMuted ? stripForSpeech(caption).slice(0, 180) : "Go ahead, I'm listening. Try \u201Csomething spicy under 300\u201D.")
    : phase === "thinking" ? (heard ? `\u201C${heard}\u201D` : "")
    : phase === "speaking" ? stripForSpeech(caption).slice(0, 220)
    : "Mic muted. Tap the orb or the mic to continue.";

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Voice Agent Mode"
      className="fixed inset-0 z-[70] flex flex-col overflow-hidden text-white"
      style={{
        background:
          "radial-gradient(60% 46% at 50% 34%, rgba(252,128,25,0.26), transparent 70%), radial-gradient(46% 36% at 12% 96%, rgba(27,166,114,0.14), transparent 70%), radial-gradient(40% 30% at 92% 4%, rgba(255,107,53,0.12), transparent 70%), #09090E",
      }}
    >
      <header className="flex shrink-0 items-center justify-between px-5 pt-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-orange-500" />
          </span>
          Agent Mode
          <span className="ml-1 hidden rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/80 sm:inline">
            {"\u{1F4CD}"} {user.city} {"\u00B7"} {user.diet}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleRepliesMute}
            aria-pressed={repliesMuted}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold backdrop-blur transition ${
              repliesMuted
                ? "border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                : "border-white/15 bg-white/10 text-white/85 hover:bg-white/20"
            }`}
          >
            {repliesMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            <span>{repliesMuted ? "Replies muted" : "Voice replies on"}</span>
          </button>
          <button onClick={() => onExit(sentRef.current)} className="rounded-full border border-white/15 bg-white/10 p-2 backdrop-blur hover:bg-white/20" aria-label="Exit Agent Mode">
            <X size={18} />
          </button>
        </div>
      </header>

      {/* Clean non-overlapping vertical stack: orb -> live speech caption -> tool pills -> cart preview card */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-5 py-3 text-center">
        <div className={hasCard ? "scale-75 -my-6 transition-transform" : "transition-transform"}>
          <button ref={orbRef} onClick={onOrb} data-state={phase} data-audio={audioOk ? "on" : "off"} className="orb" aria-label={`${STATE_LABEL[phase]}. Tap the orb to ${phase === "speaking" ? "interrupt" : phase === "listening" ? "send" : "continue"}.`}>
            <span className="orb-glow" />
            <span className="orb-orbit" />
            <span className="orb-orbit orb-orbit--2" />
            <span className="orb-core">
              <span className="orb-layer orb-layer--listening" />
              <span className="orb-layer orb-layer--thinking" />
              <span className="orb-layer orb-layer--speaking" />
              <span className="orb-layer orb-layer--paused" />
              <span className="orb-blob orb-blob--a" />
              <span className="orb-blob orb-blob--b" />
              <span className="orb-sheen" />
            </span>
          </button>
        </div>

        <div className="max-w-xl space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-orange-300">
            {STATE_LABEL[phase]}{repliesMuted ? " \u00B7 SILENT REPLIES" : ""}
          </p>
          <p className={`font-medium leading-snug text-white/95 ${hasCard ? "text-base sm:text-lg" : "min-h-[3rem] text-xl sm:text-2xl"}`}>
            {captionText}
          </p>
          <p className="text-xs text-white/45">
            {phase === "speaking" ? "Tap the orb to interrupt" : phase === "listening" ? "Tap the orb when you are done talking" : phase === "thinking" ? "Tap the orb to cancel" : ""}
          </p>
        </div>

        {!supported && (
          <p className="max-w-md rounded-2xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            Voice Agent Mode needs speech recognition, which this browser does not provide. Please open Twiggy in Chrome or Edge.
          </p>
        )}
        {error && <p role="alert" className="max-w-md rounded-2xl border border-red-400/50 bg-red-500/10 px-4 py-2 text-sm text-red-100">{error}</p>}
        {!audioOk && supported && <p className="text-xs text-white/40">Live audio level is unavailable; the orb uses a gentle idle animation instead.</p>}

        {pills.length > 0 && (phase === "thinking" || phase === "speaking" || (repliesMuted && hasCard)) && (
          <div className="flex max-w-2xl flex-wrap items-center justify-center gap-2" aria-live="polite">
            {pills.map((p) => (
              <span key={p.key} className={`pill-in flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-xl ${PILL_STYLE[p.tone]}`}>
                {p.tone === "run" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />}
                {p.label}
              </span>
            ))}
          </div>
        )}

        {(preview || placed) && (
          <div className="pill-in w-full max-w-sm rounded-3xl border border-white/15 bg-white/10 p-4 text-left shadow-2xl backdrop-blur-2xl">
            {preview ? (
              <>
                <p className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-orange-300">
                  <span>{"\u{1F9FE}"} Cart preview</span>
                  <span className="font-medium normal-case tracking-normal text-white/60">{preview.cart.restaurant?.name}</span>
                </p>
                <ul className="mt-2 max-h-24 space-y-1 overflow-y-auto text-sm">
                  {preview.cart.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-3">
                      <span className="truncate">{i.qty} {"\u00D7"} {i.name}</span>
                      <span className="tabular-nums text-white/70">{"\u20B9"}{i.line_total}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex items-center justify-between border-t border-dashed border-white/20 pt-2 text-sm font-bold">
                  <span>To pay {"\u00B7"} ~{preview.eta_minutes} mins</span>
                  <span className="tabular-nums">{"\u20B9"}{preview.total_inr}</span>
                </div>
                <p className="mt-1.5 flex items-start gap-1 text-[11px] text-white/60">
                  <Lock size={11} className="mt-0.5 shrink-0" /> Delivering to: {preview.delivery_address}
                </p>
                {preview.requires_high_value_confirm && (
                  <p className="mt-1.5 rounded-lg bg-amber-400/15 px-2 py-1 text-[11px] text-amber-200">
                    Above {"\u20B9"}2,000: Genie will ask you to confirm twice.
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button disabled={busy} onClick={() => submit("Yes, place the order")} className="flex-1 rounded-xl bg-orange-500 py-2 text-sm font-extrabold hover:bg-orange-600 disabled:opacity-50">
                    Yes, confirm
                  </button>
                  {preview.requires_high_value_confirm && (
                    <button disabled={busy} onClick={() => submit(`Yes, I re-confirm the high-value order total of \u20B9${preview.total_inr}`)} className="rounded-xl border border-amber-300/60 px-3 py-2 text-sm font-bold text-amber-200 hover:bg-amber-300/10 disabled:opacity-50">
                      Re-confirm
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-center text-[11px] text-white/45">or just say {"\u201C"}yes{"\u201D"}</p>
              </>
            ) : placed ? (
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-green-500"><Check size={15} /></span>
                Order {placed.order_id} placed {"\u00B7"} {"\u20B9"}{placed.total_inr} {"\u00B7"} ~{placed.eta_minutes} mins
              </p>
            ) : null}
          </div>
        )}
      </main>

      <footer className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-white/10 bg-[#09090E]/80 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">
        <button onClick={toggleMute} disabled={!supported} aria-pressed={muted} aria-label={muted ? "Unmute microphone" : "Mute microphone"} className={`grid h-11 w-11 place-items-center rounded-full border backdrop-blur-xl transition disabled:opacity-40 ${muted ? "border-red-400/60 bg-red-500/20 text-red-200" : "border-white/20 bg-white/10 hover:bg-white/20"}`}>
          {muted ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <button onClick={toggleRepliesMute} aria-pressed={repliesMuted} aria-label={repliesMuted ? "Unmute Genie voice replies" : "Mute Genie voice replies"} className={`grid h-11 w-11 place-items-center rounded-full border backdrop-blur-xl transition ${repliesMuted ? "border-amber-400/60 bg-amber-500/20 text-amber-200" : "border-white/20 bg-white/10 hover:bg-white/20"}`} title={repliesMuted ? "Voice replies muted (click to turn on)" : "Mute Genie voice replies"}>
          {repliesMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <button onClick={interrupt} disabled={phase !== "speaking" && phase !== "thinking"} aria-label="Interrupt" className="flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 text-sm font-semibold backdrop-blur-xl transition hover:bg-white/20 disabled:opacity-35">
          <Square size={13} className="fill-current" /> Interrupt
        </button>
        <span className="flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 text-sm font-semibold backdrop-blur-xl">
          <ShoppingBag size={15} className="text-orange-300" /> {cart?.item_count ?? 0} {"\u00B7"} {"\u20B9"}{cart?.total_inr ?? 0}
        </span>
        <button onClick={() => onExit(sentRef.current)} className="h-11 rounded-full bg-white px-5 text-sm font-extrabold text-stone-900 transition hover:bg-orange-100">Exit Agent Mode</button>
      </footer>
    </div>
  );
}