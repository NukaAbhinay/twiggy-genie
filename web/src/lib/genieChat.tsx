"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolOrDynamicToolName, isDynamicToolUIPart, isToolUIPart, type UIMessage } from "ai";
import { createContext, useContext, useEffect, useMemo } from "react";
import { addCustomAllergens, extractAllergensFromText, getCustomAllergens } from "@/lib/customAllergens";

export interface ToolPart { toolCallId: string; state: string; input: unknown; output: any; errorText?: string }
export const isTool = (p: UIMessage["parts"][number]): p is UIMessage["parts"][number] & ToolPart => isToolUIPart(p) || isDynamicToolUIPart(p);
export const nameOf = (p: ToolPart) => getToolOrDynamicToolName(p as never);

const chatKey = (uid: string) => `twiggy_chat_${uid}`;

export function saveChat(uid: string, _messages: UIMessage[]) {
  try { window.localStorage.removeItem(chatKey(uid)); } catch {}
}

type ChatApi = ReturnType<typeof useChat>;
type GenieChat = ChatApi & { newChat: () => void };

const Ctx = createContext<GenieChat | null>(null);

/**
 * Shared Genie chat instance for the active session (Chat tab + Voice Agent Mode).
 * Starts fresh on page load, sends active Custom Allergens to Genie, and auto-saves any new allergy mentioned in chat.
 */
export function GenieChatProvider({ token, userId, children }: { token: string; userId: string; children: React.ReactNode }) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: () => ({
          Authorization: `Bearer ${token}`,
          "x-custom-allergens": getCustomAllergens().join(","),
        }),
      }),
    [token],
  );
  const chat = useChat({ transport });
  const { messages, stop, setMessages } = chat;

  useEffect(() => {
    try { window.localStorage.removeItem(chatKey(userId)); } catch {}
  }, [userId]);

  // Auto-capture any newly stated allergies from user messages (both Chat & Voice Mode)
  useEffect(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const text = lastUser.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join(" ");
    const detected = extractAllergensFromText(text);
    if (detected.length) addCustomAllergens(detected);
  }, [messages]);

  const newChat = () => { stop(); setMessages([]); };
  return <Ctx.Provider value={{ ...chat, newChat }}>{children}</Ctx.Provider>;
}

export function useGenieChat(): GenieChat {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGenieChat must be used inside <GenieChatProvider>");
  return v;
}