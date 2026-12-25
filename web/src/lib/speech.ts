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

const HINGLISH_WORDS = /\b(hai|hain|kar|karo|karna|mein|haan|nahi|bhai|aa|aaya|di|diya|doon|dun|rupaye|rupay|kya|abhi|chahiye|aur|thoda|theek|bilkul|aapka|mera|tera)\b/gi;

/** Roman-script Hinglish or Devanagari Hindi (needs two different Hinglish words to avoid English false positives). */
export function isHinglish(text: string): boolean {
  if (/[\u0900-\u097F]/.test(text)) return true;
  return new Set((text.match(HINGLISH_WORDS) ?? []).map((w) => w.toLowerCase())).size >= 2;
}

interface VoicePrefs { langs: string[]; names: RegExp[] }

// Indian voices first (in this order), then the common Google English voices as a fallback.
const HINGLISH_PREFS: VoicePrefs = {
  langs: ["hi-IN", "en-IN", "en-GB", "en-US"],
  names: [/google.*(हिन्दी|hindi)|(हिन्दी|hindi)/i, /swara/i, /neerja/i, /google uk english|google us english|google/i],
};
const ENGLISH_PREFS: VoicePrefs = {
  langs: ["en-IN", "en-US", "en-GB"],
  names: [/neerja/i, /google.*english|google uk|google us/i, /natural|neural|online/i],
};

/** Best installed voice for the preferences: name priority dominates, then locale, then neural/online quality. */
export function pickVoice(prefs: VoicePrefs = ENGLISH_PREFS): SpeechSynthesisVoice | undefined {
  if (!speechOutputSupported()) return undefined;
  const norm = (l: string) => l.replace("_", "-").toLowerCase();
  const score = (v: SpeechSynthesisVoice) => {
    const lang = prefs.langs.findIndex((l) => norm(l) === norm(v.lang));
    if (lang < 0) return 0;
    const nameIdx = prefs.names.findIndex((re) => re.test(v.name));
    return 10 + (3 - lang) * 3 + (nameIdx < 0 ? 0 : (prefs.names.length - nameIdx) * 6) + (/natural|neural|online/i.test(v.name) ? 4 : 0);
  };
  return window.speechSynthesis.getVoices().map((v) => [v, score(v)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
}
const SPEECH_RATE = 1.08;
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
    const hinglish = isHinglish(clean);
    const voice = pickVoice(hinglish ? HINGLISH_PREFS : ENGLISH_PREFS);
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
      u.lang = voice?.lang ?? (hinglish ? "hi-IN" : "en-IN");
      if (voice) u.voice = voice;
      u.rate = SPEECH_RATE; // brisk and natural, never dragging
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
