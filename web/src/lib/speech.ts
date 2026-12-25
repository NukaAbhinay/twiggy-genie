/** Browser speech helpers (Web Speech API). Output functions are no-ops where unsupported. */

// ---------- speech input (recognition types are not in lib.dom, so describe the part we use) ----------
export interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export const getRecognitionCtor = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

// ---------- speech output ----------
export const speechOutputSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Markdown, emoji and symbols that sound wrong when read aloud. */
export function stripForSpeech(text: string): string {
  return text
    .replace(/<\/?catalog_data>/g, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/₹\s?(\d[\d,]*(?:\.\d+)?)/g, "$1 rupees")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[|>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Chrome stops long utterances after ~15s, so speak sentence-sized chunks in a queue. */
function chunk(text: string, max = 200): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/[^.!?\n]+[.!?]*/g) ?? [text]) {
    let s = sentence.trim();
    while (s.length > max) {
      const cut = s.lastIndexOf(" ", max);
      out.push(s.slice(0, cut > 0 ? cut : max));
      s = s.slice(cut > 0 ? cut : max).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

/** Most natural installed voice for the preferred locales (neural/online voices beat the default robotic ones). */
export function pickVoice(prefer: string[] = ["en-IN", "en-US", "en-GB"]): SpeechSynthesisVoice | undefined {
  if (!speechOutputSupported()) return undefined;
  const norm = (l: string) => l.replace("_", "-").toLowerCase();
  const score = (v: SpeechSynthesisVoice) => {
    const i = prefer.findIndex((l) => norm(l) === norm(v.lang));
    if (i < 0) return 0;
    return 20 - i * 4 + (/natural|neural|online/i.test(v.name) ? 8 : 0) + (/google|microsoft|samantha|aria|jenny|heera|neerja|ravi|rishi/i.test(v.name) ? 3 : 0);
  };
  return window.speechSynthesis.getVoices().map((v) => [v, score(v)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
}

let pendingResolve: (() => void) | null = null;

/** Stops speaking immediately; any speakAsync promise in flight resolves. */
export function stopSpeaking() {
  if (speechOutputSupported()) window.speechSynthesis.cancel();
  const r = pendingResolve;
  pendingResolve = null;
  r?.();
}

/** Speaks `raw` (markdown and emoji stripped) and resolves when finished or interrupted. */
export function speakAsync(raw: string): Promise<void> {
  return new Promise((resolve) => {
    const clean = stripForSpeech(raw);
    if (!speechOutputSupported() || !clean) return resolve();
    stopSpeaking(); // also resolves whatever was speaking before
    const synth = window.speechSynthesis;
    const devanagari = /[\u0900-\u097F]/.test(clean);
    const voice = devanagari ? pickVoice(["hi-IN"]) : pickVoice();
    const parts = chunk(clean);
    let left = parts.length;
    const done = () => {
      if (--left > 0) return;
      pendingResolve = null;
      resolve();
    };
    pendingResolve = resolve;
    for (const part of parts) {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang ?? (devanagari ? "hi-IN" : "en-IN");
      if (voice) u.voice = voice;
      u.onend = done;
      u.onerror = done;
      synth.speak(u);
    }
  });
}

/** Fire-and-forget version used by the "Speak replies" toggle. */
export function speakText(raw: string) {
  void speakAsync(raw);
}
