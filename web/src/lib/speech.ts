/** Browser speech output helpers (Web Speech API). All functions are no-ops where unsupported. */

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

export function stopSpeaking() {
  if (speechOutputSupported()) window.speechSynthesis.cancel();
}

export function speakText(raw: string) {
  if (!speechOutputSupported()) return;
  const clean = stripForSpeech(raw);
  if (!clean) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const lang = /[\u0900-\u097F]/.test(clean) ? "hi-IN" : "en-IN";
  const voice = synth.getVoices().find((v) => v.lang.replace("_", "-") === lang) ?? synth.getVoices().find((v) => v.lang.startsWith(lang.slice(0, 2)));
  for (const part of chunk(clean)) {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = lang;
    if (voice) u.voice = voice;
    synth.speak(u);
  }
}
