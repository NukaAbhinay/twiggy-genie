"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolOrDynamicToolName, isDynamicToolUIPart, isToolUIPart, type UIMessage } from "ai";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

export interface ToolPart { toolCallId: string; state: string; input: unknown; output: any; errorText?: string }
export const isTool = (p: UIMessage["parts"][number]): p is UIMessage["parts"][number] & ToolPart => isToolUIPart(p) || isDynamicToolUIPart(p);
export const nameOf = (p: ToolPart) => getToolOrDynamicToolName(p as never);

// ---------- chat persistence (per user, localStorage) ----------
const chatKey = (uid: string) => `twiggy_chat_${uid}`;

function loadChat(uid: string): UIMessage[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(chatKey(uid)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    // Drop tool calls that never finished (the tab was closed mid-stream) so no spinner hangs forever.
    return (parsed as UIMessage[])
      .map((m) => ({ ...m, parts: m.parts.filter((p) => !(isTool(p) && (p.state === "input-streaming" || p.state === "input-available"))) }))
      .filter((m) => m.parts.length > 0);
  } catch {
    return [];
  }
}

export function saveChat(uid: string, messages: UIMessage[]) {
  if (!messages.length) return void window.localStorage.removeItem(chatKey(uid));
  let keep = messages.slice(-40);
  while (keep.length) {
    try { window.localStorage.setItem(chatKey(uid), JSON.stringify(keep)); return; } catch { keep = keep.slice(Math.ceil(keep.length / 2)); } // quota: drop the oldest half
  }
  window.localStorage.removeItem(chatKey(uid));
}

type ChatApi = ReturnType<typeof useChat>;
type GenieChat = ChatApi & { newChat: () => void };

const Ctx = createContext<GenieChat | null>(null);

/**
 * One chat instance for the whole app, so the normal Chat tab and the full-screen Agent Mode share the same
 * conversation, the same /api/chat stream (MCP tools, guardrails, 429 fallback) and the same saved history.
 */
export function GenieChatProvider({ token, userId, children }: { token: string; userId: string; children: React.ReactNode }) {
  const transport = useMemo(
    () => new DefaultChatTransport({ api: "/api/chat", headers: () => ({ Authorization: `Bearer ${token}` }) }),
    [token],
  );
  const [initial] = useState(() => loadChat(userId));
  const chat = useChat({ transport, messages: initial });
  const { messages, status, stop, setMessages } = chat;

  useEffect(() => { if (status === "ready" || status === "error") saveChat(userId, messages); }, [messages, status, userId]);

  const newChat = () => { stop(); setMessages([]); saveChat(userId, []); };
  return <Ctx.Provider value={{ ...chat, newChat }}>{children}</Ctx.Provider>;
}

export function useGenieChat(): GenieChat {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGenieChat must be used inside <GenieChatProvider>");
  return v;
}
