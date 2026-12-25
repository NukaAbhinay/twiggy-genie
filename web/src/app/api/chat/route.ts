import { google } from "@ai-sdk/google";
import { convertToModelMessages, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream, type UIMessage } from "ai";
import { getGenieContext } from "@/lib/context";
import { connectMcpTools } from "@/lib/mcpTools";
import { buildSystemPrompt } from "@/lib/systemPrompt";

export const maxDuration = 60;

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function fetchJson<T>(path: string, token: string): Promise<{ status: number; data?: T }> {
  const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  return { status: res.status, data: res.ok ? ((await res.json()) as T) : undefined };
}

export async function POST(req: Request) {
  const token = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return Response.json({ error: "missing_token" }, { status: 401 });
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json({ error: "GOOGLE_GENERATIVE_AI_API_KEY is not set in web/.env.local" }, { status: 500 });
  }

  const { messages } = (await req.json()) as { messages: UIMessage[] };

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

  const result = streamText({
    model: google("gemini-2.5-flash"),
    instructions: buildSystemPrompt(user, orders.data ?? [], context),
    messages: await convertToModelMessages(messages, { tools }),
    tools,
    stopWhen: isStepCount(8),
    // A small thinking budget keeps tool-calling accurate while cutting latency and token cost.
    providerOptions: { google: { thinkingConfig: { thinkingBudget: 512 } } },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (e) => (e instanceof Error ? e.message : "Something went wrong talking to the model."),
      onFinish: () => void close().catch(() => { }),
    }),
  });
}
