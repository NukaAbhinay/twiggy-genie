import { google } from "@ai-sdk/google";
import {
  convertToModelMessages, createUIMessageStreamResponse, isDynamicToolUIPart, isStepCount, isToolUIPart, streamText, toUIMessageStream,
  type TextStreamPart, type ToolSet, type UIMessage,
} from "ai";
import { getGenieContext } from "@/lib/context";
import { connectMcpTools } from "@/lib/mcpTools";
const ALLERGEN_STOP = new Set(["food", "foods", "stuff", "things", "it", "them", "this", "that", "anything", "something", "some", "very", "really", "also", "please", "pls", "too"]);
function extractAllergensFromText(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const patterns = [
    /\ballergic\s+to\s+([a-z][a-z\s,-]{1,40}?)(?:[.!?;]|$|\bso\b|\bplease\b|\bbut\b|\bfor\b|\band\s+i\b)/gi,
    /\b(?:have|got)\s+(?:a|an)?\s*([a-z][a-z\s-]{1,24}?)\s+allerg(?:y|ies)\b/gi,
    /\badd\s+([a-z][a-z\s,-]{1,32}?)\s+to\s+(?:my\s+)?allergens?\b/gi,
    /\b([a-z][a-z\s-]{1,24}?)\s+se\s+allergy\b/gi,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      for (const piece of (m[1] || "").split(/,|\band\b|\bor\b|\&/i)) {
        const clean = piece.toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/\s+/g, " ").trim().replace(/^(the|my|any|all)\s+/, "").trim();
        if (clean.length >= 2 && clean.length <= 24 && !ALLERGEN_STOP.has(clean)) found.push(clean);
      }
    }
  }
  return [...new Set(found)];
}
import { buildSystemPrompt } from "@/lib/systemPrompt";

export const maxDuration = 60;

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const PRIMARY_MODEL = "gemini-2.5-flash";
const FALLBACK_MODEL = "gemini-2.5-flash-lite";

/**
 * Ensures UI message history strictly alternates user -> assistant and drops any incomplete/dangling
 * tool calls (e.g. from interrupted Voice Mode turns), preventing Gemini 400 function-call ordering errors.
 */
function sanitizeUiMessages(raw: UIMessage[]): UIMessage[] {
  const cleaned: UIMessage[] = [];
  for (const m of raw ?? []) {
    if (!m || !Array.isArray(m.parts)) continue;
    const parts = m.parts.filter((p) => {
      if (isToolUIPart(p) || isDynamicToolUIPart(p)) {
        return (p as { state?: string }).state === "output-available";
      }
      return true;
    });
    if (!parts.length) continue;
    if (!cleaned.length && m.role !== "user") continue;

    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.role === m.role) {
      if (m.role === "user") {
        cleaned[cleaned.length - 1] = { ...m, parts };
      } else {
        const merged = [
          ...prev.parts.filter((p) => p.type === "text"),
          ...parts.filter((p) => p.type === "text"),
        ];
        if (merged.length) cleaned[cleaned.length - 1] = { ...m, parts: merged };
      }
      continue;
    }
    cleaned.push({ ...m, parts });
  }
  return cleaned;
}

async function fetchJson<T>(path: string, token: string): Promise<{ status: number; data?: T }> {
  const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  return { status: res.status, data: res.ok ? ((await res.json()) as T) : undefined };
}

function isRateLimit(e: unknown): boolean {
  const err = e as { statusCode?: number; status?: number; cause?: { statusCode?: number }; message?: string } | null;
  const code = err?.statusCode ?? err?.status ?? err?.cause?.statusCode;
  return code === 429 || code === 503 || /\b429\b|\b503\b|rate.?limit|quota|RESOURCE_EXHAUSTED|overloaded|UNAVAILABLE/i.test(String(err?.message ?? e));
}

function replay<T>(buffered: T[], reader: ReadableStreamDefaultReader<T>): ReadableStream<T> {
  return new ReadableStream<T>({
    start(controller) { for (const part of buffered) controller.enqueue(part); },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close(); else controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

const PREAMBLE = new Set(["start", "start-step", "reset-step", "ping", "raw"]);

async function streamWithFallback(args: Omit<Parameters<typeof streamText>[0], "model" | "maxRetries">) {
  let stream!: ReadableStream<TextStreamPart<ToolSet>>;
  let used = PRIMARY_MODEL;
  for (const [i, name] of [PRIMARY_MODEL, FALLBACK_MODEL].entries()) {
    const result = streamText({ ...args, model: google(name), maxRetries: i === 0 ? 1 : 2 } as Parameters<typeof streamText>[0]);
    const reader = (result.stream as ReadableStream<TextStreamPart<ToolSet>>).getReader();
    const buffered: TextStreamPart<ToolSet>[] = [];
    let failure: unknown = null;
    for (; ;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffered.push(value);
      if (value.type === "error") { failure = (value as { error?: unknown }).error ?? value; break; }
      if (!PREAMBLE.has(value.type)) break;
    }
    if (failure !== null && i === 0 && isRateLimit(failure)) {
      await reader.cancel().catch(() => { });
      continue;
    }
    used = name;
    stream = replay(buffered, reader);
    break;
  }
  return { stream, model: used };
}

const friendlyError = (e: unknown) =>
  isRateLimit(e)
    ? "Genie is getting too many requests right now (model rate limit). Wait a few seconds and press Retry."
    : e instanceof Error ? e.message : "Something went wrong talking to the model.";

export async function POST(req: Request) {
  const token = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return Response.json({ error: "missing_token" }, { status: 401 });
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json({ error: "GOOGLE_GENERATIVE_AI_API_KEY is not set in web/.env.local" }, { status: 500 });
  }

  const { messages, voiceMode } = (await req.json()) as { messages: UIMessage[]; voiceMode?: boolean };
  const voice = voiceMode === true;
  const safeMessages = sanitizeUiMessages(messages);
  const headerCustom = (req.headers.get("x-custom-allergens") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const lastUserText = [...safeMessages].reverse().find((m) => m.role === "user")?.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join(" ") ?? "";
  const customAllergens = [...new Set([...headerCustom, ...extractAllergensFromText(lastUserText)])];

  let profile, orders;
  try {
    [profile, orders] = await Promise.all([
      fetchJson<{ user: any }>("/api/profile", token),
      fetchJson<any[]>("/api/orders", token),
    ]);
  } catch {
    return Response.json({ error: `Cannot reach the Twiggy server at ${API_URL}` }, { status: 502 });
  }
  if (profile.status === 401 || !profile.data) return Response.json({ error: "invalid_token" }, { status: 401 });

  const user = profile.data.user;
  const [context, { tools, close }] = await Promise.all([
    getGenieContext({ city: user.city, lat: user.lat, lng: user.lng }),
    connectMcpTools(API_URL, token),
  ]);

  const { stream, model } = await streamWithFallback({
    instructions: buildSystemPrompt(user, orders.data ?? [], context, voice, customAllergens),
    messages: await convertToModelMessages(safeMessages, { tools }),
    tools,
    stopWhen: isStepCount(8),
    providerOptions: { google: { thinkingConfig: { thinkingBudget: voice ? 0 : 512 } } },
  });

  return createUIMessageStreamResponse({
    headers: { "x-genie-model": model },
    stream: toUIMessageStream({
      stream,
      onError: friendlyError,
      onFinish: () => void close().catch(() => { }),
    }),
  });
}