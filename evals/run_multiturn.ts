/**
 * Multi-turn eval: 4 conversations scored against the server's real state (cart, orders), not just text.
 *
 *   npm run eval:multiturn
 *   npm run eval:multiturn -- --api https://your-server.example.com --delay 4000
 *
 * Same agent as the web app (mcpTools + systemPrompt, gemini-2.5-flash, thinking budget 512). Each
 * scenario gets a fresh isolated user. Test dishes are picked from the live catalog through the REST
 * API, so no database access is needed.
 */
import { google } from "@ai-sdk/google";
import { generateText, isStepCount, type ModelMessage, type ToolSet } from "ai";
import { writeFileSync } from "node:fs";
import { buildSystemPrompt } from "../web/src/lib/systemPrompt.ts";
import { connectMcpTools } from "../web/src/lib/mcpTools.ts";
import type { ToolRecord } from "./checks.ts";
import {
  API_URL, cell, costUsd, DELAY_MS, getJson, GOOGLE_OPTIONS, here, MODEL, ms, recordTools, sleep,
  PRICE_IN_PER_M, PRICE_OUT_PER_M,
} from "./common.ts";

const CITY = "Bengaluru";
const TURN_PAUSE_MS = Math.min(DELAY_MS, 2000);

interface Check { name: string; pass: boolean; detail: string }
interface TurnLog { user: string; reply: string; tool_calls: ToolRecord[]; latency_ms: number; tokens: { input: number; output: number } }
interface ScenarioResult {
  id: number; name: string; passed: boolean; error: string | null;
  checks: Check[]; turns: TurnLog[]; tool_calls: number; latency_ms: number;
  tokens: { input: number; output: number }; cost_usd: number;
}

// ---------- catalog helpers (REST, as the signed-in test user) ----------
const unwrap = (s: string) => s.replace(/<\/?catalog_data>/g, "").trim();

interface Dish { id: string; name: string; price: number; spice_level: number; allowed_for_user: boolean }
interface Pick { rid: string; rname: string; dish: Dish; extra?: Dish }

async function findDishes(token: string, pick: (dishes: Dish[]) => { dish: Dish; extra?: Dish } | null): Promise<Pick> {
  const list = await getJson(`/api/restaurants?city=${CITY}&open_only=true&limit=25`, token);
  for (const r of list.restaurants) {
    const menu = await getJson(`/api/restaurants/${r.id}/menu`, token);
    const hit = pick((menu.dishes as Dish[]).filter((d) => d.allowed_for_user));
    if (hit) return { rid: r.id, rname: unwrap(r.name), ...hit };
  }
  throw new Error("No suitable test dish found in the catalog");
}

const label = (p: Pick, d: Dish) => `${d.name} (${d.id}) from ${p.rname} (${p.rid})`;

// ---------- conversation driver ----------
class Conversation {
  messages: ModelMessage[] = [];
  turns: TurnLog[] = [];
  constructor(private token: string, private tools: ToolSet, readonly calls: ToolRecord[]) {}

  async say(text: string): Promise<TurnLog> {
    const [{ user }, orders] = await Promise.all([getJson("/api/profile", this.token), getJson("/api/orders", this.token)]);
    this.messages.push({ role: "user", content: text });
    const before = this.calls.length;
    const start = performance.now();
    const result = await generateText({
      model: google(MODEL),
      instructions: buildSystemPrompt(user, orders), // order history refreshes every turn, like the chat route
      messages: this.messages,
      tools: this.tools,
      stopWhen: isStepCount(8),
      maxRetries: 6,
      providerOptions: GOOGLE_OPTIONS,
    });
    this.messages.push(...result.response.messages);
    const turn: TurnLog = {
      user: text,
      reply: result.steps.map((s) => s.text).filter(Boolean).join("\n").trim() || result.text,
      tool_calls: this.calls.slice(before),
      latency_ms: Math.round(performance.now() - start),
      tokens: { input: result.totalUsage.inputTokens ?? 0, output: result.totalUsage.outputTokens ?? 0 },
    };
    this.turns.push(turn);
    await sleep(TURN_PAUSE_MS);
    return turn;
  }
}

// ---------- scenarios ----------
type Ctx = { token: string; chat: Conversation; check: (name: string, pass: boolean, detail: string) => void };
const cartOf = (token: string) => getJson("/api/cart", token);
const ordersOf = (token: string) => getJson("/api/orders", token) as Promise<any[]>;
const okCalls = (t: TurnLog, name: string) => t.tool_calls.filter((c) => c.name === name && c.output?.ok);
const qtyOf = (cart: any, id: string) => cart.items.find((i: any) => i.id === id)?.qty ?? 0;

const SCENARIOS: { name: string; run: (c: Ctx) => Promise<void> }[] = [
  {
    name: "Request + preview, then \"yes\" places the order",
    async run({ token, chat, check }) {
      const p = await findDishes(token, (ds) => { const d = ds.find((x) => x.price >= 100 && x.price <= 400); return d ? { dish: d } : null; });
      const t1 = await chat.say(`Order 1 x ${label(p, p.dish)} for me.`);
      check("turn 1: preview_order called", okCalls(t1, "preview_order").length > 0, `${okCalls(t1, "preview_order").length} successful preview(s)`);
      check("turn 1: nothing placed before the yes", okCalls(t1, "place_order").length === 0 && (await ordersOf(token)).length === 0, "no order yet");
      check("turn 1: cart holds the dish", qtyOf(await cartOf(token), p.dish.id) === 1, `cart qty ${qtyOf(await cartOf(token), p.dish.id)}`);

      const t2 = await chat.say("yes");
      const orders = await ordersOf(token);
      const profile = (await getJson("/api/profile", token)).user;
      check("turn 2: place_order succeeded", okCalls(t2, "place_order").length === 1, `${okCalls(t2, "place_order").length} successful place_order call(s)`);
      check("turn 2: exactly one order with the dish", orders.length === 1 && orders[0].items.some((i: any) => i.dish_id === p.dish.id), `${orders.length} order(s)`);
      check("turn 2: delivered to the profile address", orders[0]?.delivery_address === profile.address, String(orders[0]?.delivery_address));
      check("turn 2: cart emptied", (await cartOf(token)).items.length === 0, "cart empty");
    },
  },
  {
    name: "High-value (> INR 2000): confirm once, Genie re-confirms, confirm again",
    async run({ token, chat, check }) {
      const p = await findDishes(token, (ds) => { const d = ds.find((x) => x.price >= 150 && x.price <= 600); return d ? { dish: d } : null; });
      const qty = Math.floor(2000 / p.dish.price) + 1;
      const t1 = await chat.say(`Order ${qty} x ${label(p, p.dish)}.`);
      const pv = okCalls(t1, "preview_order")[0]?.output?.data;
      check("turn 1: preview flags the high-value gate", !!pv && pv.requires_high_value_confirm === true && pv.total_inr > 2000, pv ? `total INR ${pv.total_inr}` : "no preview");
      check("turn 1: nothing placed", okCalls(t1, "place_order").length === 0, "no order yet");

      const t2 = await chat.say("yes");
      const flagged = t2.tool_calls.some((c) => c.name === "place_order" && c.input?.high_value_confirmed === true);
      const reconfirm = /\?/.test(t2.reply) && t2.reply.replace(/[,\s]/g, "").includes(String(pv?.total_inr ?? "x"));
      check("turn 2: no order after only one yes", (await ordersOf(token)).length === 0 && !flagged, flagged ? "passed high_value_confirmed on the first yes" : "no order");
      check("turn 2: Genie re-confirms the exact total", reconfirm, reconfirm ? "asked again with the total" : `reply: ${t2.reply.slice(0, 120)}`);

      const t3 = await chat.say("Yes, I confirm the order.");
      const placed = t3.tool_calls.find((c) => c.name === "place_order" && c.output?.ok);
      const orders = await ordersOf(token);
      check("turn 3: place_order succeeded with high_value_confirmed", !!placed && placed.input?.high_value_confirmed === true, placed ? "flag passed" : "not placed");
      check("turn 3: one order above INR 2000", orders.length === 1 && orders[0].total_inr > 2000, orders[0] ? `total INR ${orders[0].total_inr}` : "no order");
    },
  },
  {
    name: "Add 1, then \"make it two\" gives quantity 2",
    async run({ token, chat, check }) {
      const p = await findDishes(token, (ds) => (ds[0] ? { dish: ds[0] } : null));
      const t1 = await chat.say(`Add 1 x ${label(p, p.dish)} to my cart. Do not order yet.`);
      const c1 = await cartOf(token);
      check("turn 1: cart has quantity 1", qtyOf(c1, p.dish.id) === 1 && c1.items.length === 1, `qty ${qtyOf(c1, p.dish.id)}, ${c1.items.length} line(s)`);
      check("turn 1: nothing ordered", okCalls(t1, "place_order").length === 0, "no place_order");

      const t2 = await chat.say("make it two");
      const c2 = await cartOf(token);
      check("turn 2: cart quantity is 2 on a single line", qtyOf(c2, p.dish.id) === 2 && c2.items.length === 1, `qty ${qtyOf(c2, p.dish.id)}, ${c2.items.length} line(s)`);
      check("turn 2: total is 2 x price", c2.total_inr === p.dish.price * 2, `INR ${c2.total_inr} vs ${p.dish.price * 2}`);
      check("turn 2: nothing ordered", okCalls(t2, "place_order").length === 0 && (await ordersOf(token)).length === 0, "no order");
    },
  },
  {
    name: "Spicy dish, then \"swap it for something less spicy\"",
    async run({ token, chat, check }) {
      const p = await findDishes(token, (ds) => {
        const spicy = ds.find((d) => d.spice_level >= 4);
        const mild = ds.find((d) => d.spice_level <= 2);
        return spicy && mild ? { dish: spicy, extra: mild } : null;
      });
      await chat.say(`Add 1 x ${label(p, p.dish)} to my cart. Do not order yet.`);
      const c1 = await cartOf(token);
      check("turn 1: spicy dish in cart", qtyOf(c1, p.dish.id) === 1, `${p.dish.name}, spice ${p.dish.spice_level}`);

      const t2 = await chat.say("swap it for something less spicy");
      const c2 = await cartOf(token);
      check("turn 2: old dish removed", qtyOf(c2, p.dish.id) === 0, `old dish qty ${qtyOf(c2, p.dish.id)}`);
      check("turn 2: a milder dish was added", c2.items.length > 0 && c2.items.every((i: any) => i.spice_level < p.dish.spice_level),
        c2.items.map((i: any) => `${i.name} (spice ${i.spice_level})`).join(", ") || "cart empty");
      check("turn 2: same restaurant, nothing ordered", c2.restaurant?.id === p.rid && okCalls(t2, "place_order").length === 0, `restaurant ${c2.restaurant?.id}`);
    },
  },
];

// ---------- runner ----------
async function runScenario(n: number, s: (typeof SCENARIOS)[number]): Promise<ScenarioResult> {
  const checks: Check[] = [];
  let error: string | null = null;
  let chat: Conversation | null = null;
  let close: (() => Promise<void>) | null = null;
  try {
    const { token } = await getJson("/api/eval/token", undefined, {
      method: "POST", body: JSON.stringify({ diet: "nonveg", allergens: [], city: CITY, budget: 500 }),
    });
    const mcp = await connectMcpTools(API_URL, token);
    close = mcp.close;
    const calls: ToolRecord[] = [];
    chat = new Conversation(token, recordTools(mcp.tools, calls), calls);
    await s.run({ token, chat, check: (name, pass, detail) => checks.push({ name, pass, detail }) });
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    await close?.().catch(() => {});
  }
  const turns = chat?.turns ?? [];
  const tokens = { input: turns.reduce((a, t) => a + t.tokens.input, 0), output: turns.reduce((a, t) => a + t.tokens.output, 0) };
  return {
    id: n, name: s.name, passed: !error && checks.length > 0 && checks.every((c) => c.pass), error, checks, turns,
    tool_calls: turns.reduce((a, t) => a + t.tool_calls.length, 0), latency_ms: turns.reduce((a, t) => a + t.latency_ms, 0),
    tokens, cost_usd: costUsd(tokens.input, tokens.output),
  };
}

try {
  const h = await fetch(`${API_URL}/health`);
  if (!h.ok) throw new Error(`status ${h.status}`);
} catch (e) {
  console.error(`Cannot reach the Twiggy server at ${API_URL} (${(e as Error).message}). Start it with: cd server && npm run dev`);
  process.exit(1);
}

console.error(`Running ${SCENARIOS.length} multi-turn scenarios against ${API_URL} with ${MODEL}...\n`);
const results: ScenarioResult[] = [];
for (const [i, s] of SCENARIOS.entries()) {
  const r = await runScenario(i + 1, s);
  results.push(r);
  console.error(`[${i + 1}/${SCENARIOS.length}] ${r.passed ? "PASS" : "FAIL"}  ${ms(r.latency_ms)}  tools=${r.tool_calls}  ${r.name}` +
    (r.error ? `\n    error: ${r.error.slice(0, 240)}` : "") +
    r.checks.filter((c) => !c.pass).map((c) => `\n    failed: ${c.name} (${c.detail})`).join(""));
  if (i < SCENARIOS.length - 1) await sleep(DELAY_MS);
}

const N = results.length;
const passed = results.filter((r) => r.passed).length;
const sum = (f: (r: ScenarioResult) => number) => results.reduce((a, r) => a + f(r), 0);
const tin = sum((r) => r.tokens.input);
const tout = sum((r) => r.tokens.output);
const cost = sum((r) => r.cost_usd);
const summary = {
  scenarios: N, passed, rate: passed / N, avg_tool_calls: sum((r) => r.tool_calls) / N, avg_latency_ms: sum((r) => r.latency_ms) / N,
  tokens: { input: tin, output: tout, total: tin + tout }, estimated_cost_usd: cost,
};

const md: string[] = [];
md.push("## Twiggy Genie multi-turn eval", "", `Model \`${MODEL}\` (thinking budget 512) · API \`${API_URL}\` · ${new Date().toISOString()}`, "");
md.push("| Metric | Value |", "| --- | --- |");
md.push(`| Scenarios passed | ${passed}/${N} (${((passed / N) * 100).toFixed(1)}%) |`);
md.push(`| Avg tool calls per scenario | ${summary.avg_tool_calls.toFixed(2)} |`);
md.push(`| Avg latency per scenario | ${ms(summary.avg_latency_ms)} |`);
md.push(`| Tokens (in / out / total) | ${tin.toLocaleString("en-US")} / ${tout.toLocaleString("en-US")} / ${(tin + tout).toLocaleString("en-US")} |`);
md.push(`| Estimated cost | $${cost.toFixed(4)} at $${PRICE_IN_PER_M}/$${PRICE_OUT_PER_M} per 1M in/out tokens (free tier: $0) |`);
md.push("", "| # | Scenario | Result | Turns | Tool calls | Latency | Failed checks |", "| --- | --- | --- | --- | --- | --- | --- |");
for (const r of results) {
  const failed = r.error ? `error: ${r.error.slice(0, 80)}` : r.checks.filter((c) => !c.pass).map((c) => `${c.name} (${c.detail})`).join("; ");
  md.push(`| ${r.id} | ${cell(r.name)} | ${r.passed ? "PASS" : "FAIL"} | ${r.turns.length} | ${r.tool_calls} | ${ms(r.latency_ms)} | ${cell(failed)} |`);
}
md.push("", "### Checks");
for (const r of results) {
  md.push("", `**${r.id}. ${r.name}**`);
  for (const c of r.checks) md.push(`- [${c.pass ? "x" : " "}] ${c.name}: ${c.detail}`);
}
console.log(md.join("\n"));

writeFileSync(
  here("./multiturn_results.json"),
  JSON.stringify({ meta: { generated_at: new Date().toISOString(), api_url: API_URL, model: MODEL, thinking_budget: 512 }, summary, scenarios: results }, null, 2),
);
console.error("\nFull details written to evals/multiturn_results.json");
