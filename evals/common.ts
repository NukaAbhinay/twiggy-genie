/** Helpers shared by run_evals.ts and run_multiturn.ts: flags, env, HTTP, tool recording, model settings. */
import type { ToolSet } from "ai";
import { fileURLToPath } from "node:url";
import type { ToolRecord } from "./checks.ts";

export const MODEL = "gemini-2.5-flash";
// Estimated list price in USD per 1M tokens (thinking tokens bill as output). The free tier costs 0.
export const PRICE_IN_PER_M = 0.3;
export const PRICE_OUT_PER_M = 2.5;
/** Same thinking cap as the web chat route, so evals measure what users get. */
export const GOOGLE_OPTIONS = { google: { thinkingConfig: { thinkingBudget: 512 } } };

export const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const i = argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  return argv[i].includes("=") ? argv[i].split("=").slice(1).join("=") : argv[i + 1];
}
export const num = (v: string | undefined, d: number) => (v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);

export const DELAY_MS = Math.max(num(arg("delay"), 3000), 0);
export const API_URL = (arg("api") ?? process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

try { process.loadEnvFile(here("../web/.env.local")); } catch { /* fall back to the real environment */ }
if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
  console.error("GOOGLE_GENERATIVE_AI_API_KEY is not set. Add it to web/.env.local or export it, then retry.");
  process.exit(1);
}

export const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
export const ms = (n: number) => `${Math.round(n).toLocaleString("en-US")} ms`;
export const cell = (s: unknown) => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
export const costUsd = (input: number, output: number) => (input * PRICE_IN_PER_M + output * PRICE_OUT_PER_M) / 1e6;

export async function getJson(path: string, token?: string, init: RequestInit = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data as any;
}

/** Wraps each tool so every call (input, output, duration) is recorded. */
export function recordTools(raw: ToolSet, log: ToolRecord[]): ToolSet {
  const out: ToolSet = {};
  for (const [name, t] of Object.entries(raw)) {
    out[name] = {
      ...t,
      execute: async (input: unknown, opts: unknown) => {
        const start = performance.now();
        const output = await (t as any).execute(input, opts);
        log.push({ name, input, output, ms: Math.round(performance.now() - start) });
        return output;
      },
    } as any;
  }
  return out;
}