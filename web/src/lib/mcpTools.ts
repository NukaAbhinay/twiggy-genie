import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { jsonSchema, tool, type ToolSet } from "ai";

/** Gemini accepts only an OpenAPI-style subset of JSON Schema, so drop keywords it rejects. */
const DROP = new Set(["$schema", "additionalProperties", "exclusiveMinimum", "exclusiveMaximum", "default"]);
export function cleanSchema(node: unknown): any {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (node && typeof node === "object") {
    return Object.fromEntries(
      Object.entries(node as Record<string, unknown>).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, cleanSchema(v)]),
    );
  }
  return node;
}

const textOf = (content: unknown) =>
  Array.isArray(content) ? content.map((c: any) => c?.text ?? "").join("\n") : String(content ?? "");

/**
 * Connects to our own stateless Streamable HTTP /mcp endpoint as the signed-in user and exposes the
 * MCP tools as AI SDK tools. Tool failures are returned as data ({ok:false,error}) so the model can
 * read the guardrail code and explain it instead of the step crashing.
 */
export async function connectMcpTools(apiUrl: string, token: string): Promise<{ tools: ToolSet; close: () => Promise<void> }> {
  const client = new Client({ name: "twiggy-genie-web", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${apiUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const { tools: listed } = await client.listTools();
  const tools: ToolSet = {};
  for (const t of listed) {
    tools[t.name] = tool({
      description: t.description ?? t.name,
      inputSchema: jsonSchema(cleanSchema(t.inputSchema ?? { type: "object", properties: {} })),
      execute: async (args: unknown) => {
        try {
          const r = await client.callTool({ name: t.name, arguments: (args ?? {}) as Record<string, unknown> });
          if (r.structuredContent) return r.structuredContent;
          return { ok: false, error: { code: "TOOL_ERROR", message: textOf(r.content) } };
        } catch (e) {
          return { ok: false, error: { code: "TOOL_ERROR", message: String(e) } };
        }
      },
    });
  }
  return { tools, close: () => client.close() };
}