"use client";

import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { speechOutputSupported, stopSpeaking } from "@/lib/speech";

// The Web Speech recognition types are not in lib.dom, so describe the small part we use.
interface Recognition {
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

const getRecognitionCtor = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in the browser address bar.",
  "service-not-allowed": "Microphone access is blocked. Allow it in the browser address bar.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition needs an internet connection.",
};

export interface VoiceControlsProps {
  /** Called with live transcript while listening (final=false) and once with the final text (final=true). */
  onTranscript: (text: string, final: boolean, autoSend: boolean) => void;
  speakOn: boolean;
  onSpeakToggle: () => void;
  disabled?: boolean;
  onListeningChange?: (listening: boolean) => void;
}

export function VoiceControls({ onTranscript, speakOn, onSpeakToggle, disabled, onListeningChange }: VoiceControlsProps) {
  const [micOk, setMicOk] = useState(false);
  const [speakerOk, setSpeakerOk] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoSend, setAutoSend] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<Recognition | null>(null);
  const transcript = useRef("");
  const cb = useRef({ onTranscript, autoSend, onListeningChange });
  cb.current = { onTranscript, autoSend, onListeningChange };

  // Feature detection must wait for the browser (avoids a server/client markup mismatch).
  useEffect(() => {
    setMicOk(getRecognitionCtor() !== null);
    setSpeakerOk(speechOutputSupported());
    return () => { recRef.current?.abort(); stopSpeaking(); };
  }, []);

  function start() {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    stopSpeaking(); // never listen to Genie's own voice
    setError(null);
    transcript.current = "";

    const rec = new Ctor();
    rec.lang = "en-IN"; // Indian English; also copes with Hinglish in Roman script
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => { setListening(true); cb.current.onListeningChange?.(true); };
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      transcript.current = text.trim();
      cb.current.onTranscript(transcript.current, false, cb.current.autoSend);
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") setError(ERRORS[e.error] ?? `Voice input error: ${e.error}`);
    };
    rec.onend = () => {
      setListening(false);
      cb.current.onListeningChange?.(false);
      recRef.current = null;
      if (transcript.current) cb.current.onTranscript(transcript.current, true, cb.current.autoSend);
      transcript.current = "";
    };
    recRef.current = rec;
    try { rec.start(); } catch { setError("Could not start the microphone."); }
  }

  const toggleMic = () => (listening ? recRef.current?.stop() : start());

  const micTitle = !micOk
    ? "Voice input is not supported in this browser. Try Chrome or Edge."
    : listening ? "Stop listening" : "Speak your order (English or Hinglish)";
  const speakTitle = !speakerOk
    ? "Spoken replies are not supported in this browser."
    : speakOn ? "Genie reads replies aloud (click to mute)" : "Turn on spoken replies";

  return (
    <div className="relative flex items-center gap-1.5">
      {error && (
        <p role="alert" className="absolute bottom-full right-0 mb-2 w-64 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 shadow">{error}</p>
      )}

      <button
        type="button" onClick={toggleMic} disabled={!micOk || disabled} title={micTitle} aria-label={micTitle} aria-pressed={listening}
        className={`rounded-full p-2.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
          listening ? "animate-pulse bg-red-500 text-white" : "border border-stone-200 bg-white text-stone-600 hover:border-orange-300 hover:text-orange-600"
        }`}
      >
        {micOk ? <Mic size={16} /> : <MicOff size={16} />}
      </button>

      {micOk && (
        <label className="hidden cursor-pointer select-none items-center gap-1 text-[11px] text-stone-500 sm:flex" title="Send automatically when you stop speaking">
          <input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} className="accent-orange-500" />
          Auto-send
        </label>
      )}

      <button
        type="button" onClick={onSpeakToggle} disabled={!speakerOk} title={speakTitle} aria-label={speakTitle} aria-pressed={speakOn}
        className={`flex items-center gap-1 rounded-full border px-2.5 py-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${
          speakOn ? "border-orange-300 bg-orange-50 text-orange-700" : "border-stone-200 bg-white text-stone-500 hover:border-orange-300"
        }`}
      >
        {speakOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
        <span className="hidden md:inline">Speak replies</span>
      </button>
    </div>
  );
}
