import { google } from "@ai-sdk/google";
import {
  convertToModelMessages, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream,
  type TextStreamPart, type ToolSet, type UIMessage,
} from "ai";
import { getGenieContext } from "@/lib/context";
import { connectMcpTools } from "@/lib/mcpTools";
import { buildSystemPrompt } from "@/lib/systemPrompt";

export const maxDuration = 60;

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const PRIMARY_MODEL = "gemini-2.5-flash";
const FALLBACK_MODEL = "gemini-2.5-flash-lite";

async function fetchJson<T>(path: string, token: string): Promise<{ status: number; data?: T }> {
  const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  return { status: res.status, data: res.ok ? ((await res.json()) as T) : undefined };
}

/** Free-tier quota (429) and temporary overload (503) are the failures worth a cheaper second model. */
function isRateLimit(e: unknown): boolean {
  const err = e as { statusCode?: number; status?: number; cause?: { statusCode?: number }; message?: string } | null;
  const code = err?.statusCode ?? err?.status ?? err?.cause?.statusCode;
  return code === 429 || code === 503 || /\b429\b|\b503\b|rate.?limit|quota|RESOURCE_EXHAUSTED|overloaded|UNAVAILABLE/i.test(String(err?.message ?? e));
}

/** Re-emits already-read parts, then continues with the rest of the reader. */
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

/**
 * Streams from gemini-2.5-flash; if its very first request fails with a rate limit, transparently
 * restarts on gemini-2.5-flash-lite. Switching is only safe before any text or tool call has been
 * emitted, so we peek at the stream until the first meaningful part arrives.
 */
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
      if (!PREAMBLE.has(value.type)) break; // text or a tool call started: this model is committed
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

  // voiceMode is sent only by Agent Mode: no thinking and a spoken-style prompt. Text chat and evals leave it off.
  const { messages, voiceMode } = (await req.json()) as { messages: UIMessage[]; voiceMode?: boolean };
  const voice = voiceMode === true;

  // G2 memory: profile + order history are fetched with the user's own token on every turn.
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

  // Bonus: IST meal slot + live weather for timely suggestions. Never throws; degrades to time-only.
  const user = profile.data.user;
  const [context, { tools, close }] = await Promise.all([
    getGenieContext({ city: user.city, lat: user.lat, lng: user.lng }),
    connectMcpTools(API_URL, token),
  ]);

  const { stream, model } = await streamWithFallback({
    instructions: buildSystemPrompt(user, orders.data ?? [], context, voice),
    messages: await convertToModelMessages(messages, { tools }),
    tools,
    stopWhen: isStepCount(8),
    // Text chat: a small thinking budget keeps tool-calling accurate and cheap. Voice: none, for snappy replies.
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
