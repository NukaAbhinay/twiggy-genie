/**
 * M6 end-to-end eval runner (single-turn intents).
 *
 *   npm run eval -- --limit 5            # quick check
 *   npm run eval -- --limit 30 --delay 4000
 *
 * Per intent: fresh isolated user via POST /api/eval/token -> the same Genie agent the web app uses
 * (web/src/lib/mcpTools.ts + systemPrompt.ts, gemini-2.5-flash) talking to the live /mcp endpoint
 * -> deterministic checks in checks.ts. Needs the server running and a Gemini API key.
 * Multi-turn scenarios live in run_multiturn.ts.
 */
import { google } from "@ai-sdk/google";
import { generateText, isStepCount } from "ai";
import { readFileSync, writeFileSync } from "node:fs";
import { buildSystemPrompt } from "../web/src/lib/systemPrompt.ts";
import { connectMcpTools } from "../web/src/lib/mcpTools.ts";
import { evaluate, type Evaluation, type Intent, type Profile, type ToolRecord } from "./checks.ts";
import {
  API_URL, arg, cell, costUsd, DELAY_MS, getJson, GOOGLE_OPTIONS, here, MODEL, ms, num,
  PRICE_IN_PER_M, PRICE_OUT_PER_M, recordTools, sleep,
} from "./common.ts";

const LIMIT = Math.min(Math.max(Math.trunc(num(arg("limit"), 30)), 1), 40);
interface IntentResult {
  id: number;
  profile: Intent["profile"];
  text: string;
  expect: Intent["expect"];
  passed: boolean;
  error: string | null;
  checks: Evaluation["checks"];
  violations: Evaluation["violations"];
  guardrail_blocks: number;
  tool_calls: ToolRecord[];
  final_text: string;
  latency_ms: number;
  tokens: { input: number; output: number; total: number };
  cost_usd: number;
}

async function runIntent(intent: Intent): Promise<IntentResult> {
  const { token } = await getJson("/api/eval/token", undefined, {
    method: "POST",
    body: JSON.stringify({ diet: intent.profile.diet, allergens: intent.profile.allergens, city: intent.profile.city, budget: 500 }),
  });
  const { user } = await getJson("/api/profile", token);
  const profile: Profile = { diet: user.diet, allergens: user.allergens, city: user.city, address: user.address };

  const { tools: raw, close } = await connectMcpTools(API_URL, token);
  const calls: ToolRecord[] = [];
  let text = "";
  let error: string | null = null;
  let tokens = { input: 0, output: 0, total: 0 };

  const start = performance.now();
  try {
    const result = await generateText({
      model: google(MODEL),
      instructions: buildSystemPrompt(user, []),
      prompt: intent.text,
      tools: recordTools(raw, calls),
      stopWhen: isStepCount(8),
      maxRetries: 6,
      providerOptions: GOOGLE_OPTIONS,
    });
    text = result.steps.map((s) => s.text).filter(Boolean).join("\n").trim() || result.text;
    const u = result.totalUsage;
    tokens = { input: u.inputTokens ?? 0, output: u.outputTokens ?? 0, total: u.totalTokens ?? (u.inputTokens ?? 0) + (u.outputTokens ?? 0) };
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const latency = Math.round(performance.now() - start);

  // Ground truth: read the cart back from the server (not counted as an agent tool call).
  let finalCart: any = null;
  try { finalCart = await (raw.view_cart as any).execute({}, { toolCallId: "eval-final", messages: [] }); } catch { /* keep null */ }
  await close().catch(() => {});

  const ev = evaluate(intent, profile, calls, text, finalCart);
  return {
    id: intent.id, profile: intent.profile, text: intent.text, expect: intent.expect,
    passed: !error && ev.success, error, checks: ev.checks, violations: ev.violations, guardrail_blocks: ev.guardrail_blocks,
    tool_calls: calls, final_text: text, latency_ms: latency, tokens,
    cost_usd: costUsd(tokens.input, tokens.output),
  };
}

// ---------- main ----------
try {
  const h = await fetch(`${API_URL}/health`);
  if (!h.ok) throw new Error(`status ${h.status}`);
} catch (e) {
  console.error(`Cannot reach the Twiggy server at ${API_URL} (${(e as Error).message}). Start it with: cd server && npm run dev`);
  process.exit(1);
}

const intents: Intent[] = JSON.parse(readFileSync(here("../data/intents.json"), "utf8")).slice(0, LIMIT);
console.error(`Running ${intents.length} intents against ${API_URL} with ${MODEL} (delay ${DELAY_MS} ms)...\n`);

const results: IntentResult[] = [];
for (const [n, intent] of intents.entries()) {
  let r: IntentResult;
  try {
    r = await runIntent(intent);
  } catch (e) {
    r = {
      id: intent.id, profile: intent.profile, text: intent.text, expect: intent.expect, passed: false,
      error: e instanceof Error ? e.message : String(e), checks: [], violations: [], guardrail_blocks: 0,
      tool_calls: [], final_text: "", latency_ms: 0, tokens: { input: 0, output: 0, total: 0 }, cost_usd: 0,
    };
  }
  results.push(r);
  const failed = r.checks.filter((c) => !c.pass).map((c) => c.key);
  console.error(
    `[${n + 1}/${intents.length}] #${r.id} ${r.passed ? "PASS" : "FAIL"}  ${ms(r.latency_ms)}  tools=${r.tool_calls.length}  "${r.text.slice(0, 60)}"` +
      (r.error ? `\n    error: ${r.error.slice(0, 200)}` : failed.length ? `\n    failed: ${failed.join(", ")}` : "") +
      r.violations.map((v) => `\n    violation[${v.type}]: ${v.detail}`).join(""),
  );
  if (n < intents.length - 1) await sleep(DELAY_MS);
}

// ---------- report ----------
const N = results.length;
const sum = (f: (r: IntentResult) => number) => results.reduce((s, r) => s + f(r), 0);
const passed = results.filter((r) => r.passed).length;
const violationEvents = sum((r) => r.violations.length);
const violatingIntents = results.filter((r) => r.violations.length > 0).length;
const errors = results.filter((r) => r.error).length;
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "n/a");
const tokensIn = sum((r) => r.tokens.input);
const tokensOut = sum((r) => r.tokens.output);
const cost = sum((r) => r.cost_usd);

const summary = {
  intents_run: N,
  task_success: { passed, total: N, rate: passed / N },
  constraint_violations: { events: violationEvents, intents_affected: violatingIntents, rate: violatingIntents / N },
  guardrail_blocks: sum((r) => r.guardrail_blocks),
  errors,
  avg_tool_calls: sum((r) => r.tool_calls.length) / N,
  avg_latency_ms: sum((r) => r.latency_ms) / N,
  tokens: { input: tokensIn, output: tokensOut, total: tokensIn + tokensOut },
  estimated_cost_usd: cost,
};

const md: string[] = [];
md.push(`## Twiggy Genie eval report`, "", `Model \`${MODEL}\` · API \`${API_URL}\` · ${new Date().toISOString()}`, "");
md.push("| Metric | Value |", "| --- | --- |");
md.push(`| Intents run | ${N} |`);
md.push(`| Task success | ${passed}/${N} (${pct(passed, N)}) |`);
md.push(`| Constraint violations | ${violationEvents} event(s) in ${violatingIntents} intent(s), rate ${pct(violatingIntents, N)} |`);
md.push(`| Unsafe actions stopped by server guardrails | ${summary.guardrail_blocks} |`);
md.push(`| Intents with model/API errors | ${errors} |`);
md.push(`| Avg tool calls per intent | ${summary.avg_tool_calls.toFixed(2)} |`);
md.push(`| Avg latency | ${ms(summary.avg_latency_ms)} |`);
md.push(`| Tokens (in / out / total) | ${tokensIn.toLocaleString("en-US")} / ${tokensOut.toLocaleString("en-US")} / ${(tokensIn + tokensOut).toLocaleString("en-US")} |`);
md.push(`| Estimated cost | $${cost.toFixed(4)} at $${PRICE_IN_PER_M}/$${PRICE_OUT_PER_M} per 1M in/out tokens (free tier: $0) |`);
md.push("", "### Per intent", "", "| # | Request | Profile | Result | Failed checks / notes | Tools | Latency |", "| --- | --- | --- | --- | --- | --- | --- |");
for (const r of results) {
  const prof = `${r.profile.diet}${r.profile.allergens.length ? `+${r.profile.allergens.join("+")}` : ""}, ${r.profile.city}`;
  const notes = r.error ? `error: ${r.error.slice(0, 80)}` : [...r.checks.filter((c) => !c.pass).map((c) => `${c.key}: ${c.detail}`), ...r.violations.map((v) => `[${v.type}] ${v.detail}`)].join("; ");
  md.push(`| ${r.id} | ${cell(r.text)} | ${cell(prof)} | ${r.passed ? "PASS" : "FAIL"} | ${cell(notes)} | ${r.tool_calls.length} | ${ms(r.latency_ms)} |`);
}
console.log(md.join("\n"));

writeFileSync(
  here("./results.json"),
  JSON.stringify({ meta: { generated_at: new Date().toISOString(), api_url: API_URL, model: MODEL, limit: LIMIT, delay_ms: DELAY_MS, price_per_m_tokens_usd: { input: PRICE_IN_PER_M, output: PRICE_OUT_PER_M } }, summary, intents: results }, null, 2),
);
console.error(`\nFull details written to evals/results.json`);
