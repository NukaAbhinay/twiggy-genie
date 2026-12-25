# Twiggy Genie

A food-delivery commerce backend, a **remote MCP server**, and a chat/voice agent ("Genie") that orders food through that same MCP server. Diet, allergen, closed-restaurant, confirmation and high-value rules are enforced in **server code**, not in prompts. An automated eval suite and a live in-app security audit prove it.

- Spec the build followed: [`.kiro/steering/twiggy-spec.md`](.kiro/steering/twiggy-spec.md)
- Design details, schema and guardrail map: [`ARCHITECTURE.md`](ARCHITECTURE.md)

## Live links

| What | URL |
| --- | --- |
| **Unified live app** (UI, `/mcp`, `/api/eval/token`, `/health`) | https://twiggygenie-livid.vercel.app |
| Backend origin (Express 5 on Render, also serves every other `/api/*` route and SSE) | https://twiggy-genie-pohl.onrender.com |
| GitHub repo | https://github.com/NukaAbhinay/Twiggy-genie |

The Vercel app forwards `/mcp`, `/api/eval/token` and `/health` to the Render backend (`web/src/app/mcp/route.ts`, `web/src/app/api/eval/token/route.ts`, `web/src/app/health/route.ts` via `web/src/lib/proxy.ts`), so a grader needs only one origin.

Quick smoke test (no login needed):

```bash
curl -s https://twiggygenie-livid.vercel.app/health
# {"status":"ok","db":"up"}
```

## Feature status

"Evidence" names what actually checks the feature. UI-only items have no automated test.

### Mandatory (M1 to M6)

| ID | Requirement | Status | Where | Evidence |
| --- | --- | --- | --- | --- |
| M1 | Signup/login, profile (address, city, lat/lng, diet, allergens, default budget), 1-click demo personas, every cart and order owned by one `user_id` | Built | `server/src/routes/auth.ts`, `routes/profile.ts`, `web/src/components/AuthScreen.tsx`, `ProfileDrawer.tsx` | Server Vitest (profile/alias tests, cross-user isolation) |
| M2 | Commerce API: filters (city, cuisine, diet, max price, min rating, max ETA, open only), closed restaurants rejected, timestamp-driven order simulator, SSE tracking | Built | `server/src/services/catalog.ts`, `cart.ts`, `orders.ts`, `routes/*.ts` | Server Vitest (happy path, REST + SSE) |
| M3 | Streamable HTTP MCP server at `/mcp`, per-user Bearer auth, typed Zod schemas, 8 tools | Built | `server/src/mcp/server.ts`, `mcp/schemas.ts` | Server Vitest (tool list + schemas), Live 5-Trap Audit |
| M4 | Genie agent on our own `/mcp`: multi-turn edits, ONE clarifying question when vague, always preview then wait for an explicit yes | Built | `web/src/app/api/chat/route.ts`, `web/src/lib/systemPrompt.ts`, `web/src/lib/mcpTools.ts` | 40-intent eval, 4 multi-turn scenarios |
| M5 | Code-level guardrails (allergen, diet, closed restaurant, `confirmation_id` + cart hash, > ₹2,000 gate, profile-locked address, prompt-injection sanitizer) | Built | `server/src/services/guardrails.ts`, `orders.ts`, `lib/sanitize.ts` | 16 guardrail tests, 5/5 live audit |
| M6 | Eval runner: task success, constraint violations, avg tool calls, avg latency, estimated cost | Built | `evals/run_evals.ts`, `evals/run_multiturn.ts` | See [Evaluation results](#evaluation-results) |

### Good to have (G1 to G3)

| ID | Feature | Status | Where |
| --- | --- | --- | --- |
| G1 | Streaming replies with visible tool-call trace and guardrail badges | Built | `web/src/components/ToolTrace.tsx`, `web/src/lib/guardrail.ts` |
| G2 | Past-order memory ("your usual?") | Built | order history is injected into the prompt in `web/src/lib/systemPrompt.ts`; "Order my usual" chip in `Chat.tsx` |
| G3 | Live SSE order tracker in chat | Built | `server/src/routes/orders.ts` (`GET /api/orders/:id/stream`), `web/src/components/OrderTracker.tsx` |

### Bonus (all 4 built and live)

| Feature | Status | Where |
| --- | --- | --- |
| Hinglish understanding and replies | Built and live | rule 11 in `web/src/lib/systemPrompt.ts` |
| Time-of-day (IST meal slot) and live weather suggestions | Built and live | `web/src/lib/context.ts`, `web/src/app/api/context/route.ts` (Open-Meteo, keyless, 10-minute cache) |
| Voice in and out (Web Speech API), including the full-screen hands-free **Voice Agent Mode** with fast path | Built and live | `web/src/components/VoiceControls.tsx`, `web/src/lib/speech.ts`, `web/src/components/AgentModeOverlay.tsx`; Agent Mode sends `voiceMode: true`, which sets `thinkingBudget: 0` and a 1 to 2 sentence spoken-style prompt in `/api/chat` |
| **Group Orders via shared link** | Built and live | A host taps **Start a group order** (cart panel, or the menu header in Browse) and gets a link such as `https://twiggygenie-livid.vercel.app/group/<CODE>`. Friends open the **login-free guest page** `web/src/app/group/[code]/page.tsx`, enter a name, add or remove dishes and watch everyone's picks and the **per-person split** update every 4 seconds. The host's diet and allergens are enforced in server code (`ALLERGEN_CONFLICT`, `DIET_VIOLATION`, `RESTAURANT_CLOSED`) and a guest is only told that a dish is "not suitable", never what the host is allergic to (**privacy-safe**). The host can then **merge into their cart** (host only, once), and Genie shows the bill as usual. Code: `server/src/routes/group.ts`, `server/src/services/group.ts`, host modal `web/src/components/GroupOrderModal.tsx` |

### Extra highlights

| Feature | Where |
| --- | --- |
| **Live 5-Trap MCP Security Audit**: 5 real JSON-RPC attacks on `/mcp` as a throwaway user, with exact server error codes, per-trap latency and raw proof | `web/src/app/api/mcp-audit/route.ts`, `web/src/components/McpAudit.tsx` (Safety & MCP Lab tab) |
| Animated **Live Delivery Radar** driven by the SSE stream | `web/src/components/OrderTracker.tsx` |
| **Taste DNA** card (favorite dish/restaurant/cuisine, average spend, "Reorder my usual") derived from real order history | `web/src/components/TasteDnaCard.tsx` |
| **Meal Combo Builder** (budget, people, vibe) | `web/src/components/ComboBuilderModal.tsx` |
| Browse tab, generative dish/restaurant cards, mobile cart drawer, chat persistence | `web/src/components/BrowseTab.tsx`, `ChatCards.tsx`, `CartDrawer.tsx` |
| Gemini 429/503 fallback from `gemini-2.5-flash` to `gemini-2.5-flash-lite` | `web/src/app/api/chat/route.ts` |
| Non-blocking **budget warning**: cart and preview responses carry `default_budget_inr`, `exceeds_budget` and `budget_warning` (nothing is rejected over budget) | `server/src/services/cart.ts` (`budgetFields`), `server/src/mcp/schemas.ts`; shown in `CartPanel.tsx` and `OrderPreviewCard.tsx` |

## Local setup

Requirements: Node.js 20.12 or newer (developed on Node 24), a PostgreSQL database (a free Neon project works), and a Gemini API key for the web app and evals.

```bash
git clone https://github.com/NukaAbhinay/Twiggy-genie.git
cd Twiggy-genie
```

### 1. `server/` (Express 5 + MCP, port 4000)

```bash
cd server
npm install
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
# edit .env: set DATABASE_URL and JWT_SECRET (see table below)
npm run migrate               # creates tables from src/db/schema.sql (idempotent)
npm run seed                  # loads ../data/*.json; prints Seeded: { restaurants: '120', dishes: '3000' }
npm run dev                   # tsx watch, http://localhost:4000   (npm start = no watch)
npm run typecheck             # tsc --noEmit
npm test                      # vitest run: needs DATABASE_URL, creates and deletes its own eval users
```

### 2. `web/` (Next.js 16 App Router, port 3000)

```bash
cd web
npm install
cp .env.example .env.local    # PowerShell: Copy-Item .env.example .env.local
# edit .env.local: set GOOGLE_GENERATIVE_AI_API_KEY
npm run dev                   # http://localhost:3000
npx tsc --noEmit              # typecheck (web has no typecheck script)
npm run build && npm start    # production build, same as Vercel
```

### 3. `evals/` (needs the server running and `server/` + `web/` installed)

`evals/` has no `node_modules` of its own. `npm run eval` first links `evals/node_modules` to `web/node_modules` (`link-deps.mjs`) and runs with the `tsx` from `server/node_modules`.

```bash
cd evals
npm run eval -- --limit 5                   # quick check
npm run eval -- --limit 40 --delay 5000     # full 40-intent run -> evals/results.json
npm run eval:multiturn                      # 4 multi-turn scenarios -> evals/multiturn_results.json
npm run typecheck
```

Flags for `npm run eval`: `--limit` (default 30, maximum 40), `--delay` (ms between intents, default 3000), `--api` (default `http://localhost:4000`). `eval:multiturn` accepts `--api` and `--delay`. Both read `GOOGLE_GENERATIVE_AI_API_KEY` from `web/.env.local` or the environment.

### Environment variables

From the three `.env.example` files, plus optional variables the code also reads:

| File | Variable | Purpose |
| --- | --- | --- |
| `server/.env.example` | `DATABASE_URL` | Postgres connection string (Neon: keep `?sslmode=require`) |
| | `JWT_SECRET` | Signs the 7-day Bearer tokens (server refuses to start without it) |
| | `PORT` | Defaults to 4000 |
| | `CORS_ORIGIN` | Commented out in the example. Comma-separated allow-list; unset means `*` |
| `web/.env.example` | `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini key used by `/api/chat` |
| | `NEXT_PUBLIC_API_URL` | Backend origin, default `http://localhost:4000`. Used by the browser, `/api/chat`, `/api/mcp-audit` and the proxy routes |
| `evals/` | (no example file) | Reads `GOOGLE_GENERATIVE_AI_API_KEY` from `web/.env.local`; optional `API_URL` |

Optional, not in the examples: `TRUST_PROXY` (server; defaults to `1` when `NODE_ENV=production`), `EVAL_TOKEN_RATE_MAX` (server; default 200 requests per 15 minutes per IP on `POST /api/eval/token`), `GROUP_ITEMS_RATE_MAX` (server; default 300 guest writes per 15 minutes per IP on the public group-order routes), `NODE_ENV`.

## Test logins

There are **no seeded email/password accounts**. The three demo personas on the login screen are one-click buttons: each calls `POST /api/eval/token` and creates a fresh, isolated user with no email (address `Eval address, <City>`, lat/lng at that city's restaurant centroid). Values come from `PERSONAS` in `web/src/lib/api.ts`:

| Button | Diet | Allergens | City | Budget |
| --- | --- | --- | --- | --- |
| Veg + Peanut allergy | `veg` | `peanut` | Bengaluru | ₹500 |
| Jain | `jain` | none | Mumbai | ₹400 |
| Non-veg + Shellfish allergy | `nonveg` | `shellfish` | Chennai | ₹700 |

To use your own credentials, choose **Sign up** on the login screen (email, password of 8 or more characters, city, diet, allergens, delivery address).

Get a Bearer token for any profile from the unified live app:

```bash
curl -s -X POST https://twiggygenie-livid.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# 201 {"token":"<JWT>"}
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg` (aliases such as `Vegetarian` and `non-veg` are accepted). Allergen values are `gluten`, `tree_nut`, `peanut`, `soy`, `dairy`, `egg`, `shellfish` (aliases such as `milk`, `prawns` and `nuts` are normalized). Cities accept aliases such as `Bangalore`, `Bombay` and `Madras`.

## Connecting a real MCP client

The endpoint is `https://twiggygenie-livid.vercel.app/mcp` (stateless Streamable HTTP, `POST` only). Replace `<TOKEN>` with a token from the curl above, or copy a ready-made config (with your real token) from the **Safety & MCP Lab** tab.

**Cursor, Claude Code** (`mcp.json` / `.mcp.json`):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "https://twiggygenie-livid.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`) uses the same entry under a top-level `"servers"` key instead of `"mcpServers"`.

**Claude Desktop** does not take a remote URL with headers directly. Use the `mcp-remote` bridge (needs Node 18+):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://twiggygenie-livid.vercel.app/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer <TOKEN>" }
    }
  }
}
```

**MCP Inspector** (CLI; flag names can differ between Inspector versions, check `--help`):

```bash
npx @modelcontextprotocol/inspector --cli https://twiggygenie-livid.vercel.app/mcp \
  --transport http --header "Authorization: Bearer <TOKEN>" --method tools/list
```

Or with plain curl (no session handshake is needed because the server is stateless):

```bash
curl -s -X POST https://twiggygenie-livid.vercel.app/mcp \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The 8 tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## Evaluation results

All numbers use `gemini-2.5-flash`. Cost is an estimate at $0.30 / $2.50 per 1M input / output tokens; the Gemini free tier actually costs $0.

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Server tests | `cd server && npm test` | **35/35 pass** (28 + 7) | The original 28: 16 numbered guardrail traps plus MCP surface, multi-turn cart edits, happy path, REST/SSE, city/diet/MCP-argument aliases, `top_dishes` safety, CORS, rate limiter, 24-hour eval-user cleanup. The 7 added in Phase 11: 2 budget tests (the warning is exact and never blocks; no default budget means no warning) and 5 group-order tests (creation, public read and closed-restaurant refusal; guest add, update and remove with per-person subtotals; allergen, diet and wrong-restaurant blocks that do not disclose the host's allergy; host-only merge once; refusal to mix restaurants) |
| Single-turn eval **v1** (baseline), 40 intents | `npm run eval -- --limit 40` | **40/40 pass, 0 constraint violations**, avg 3.65 tool calls, avg 12.0 s, est. $0.21 | Before `top_dishes` and `thinkingBudget: 512`. Honest note: intents **#15, #20 and #29 used all 8 allowed agent steps** (the step cap) before finishing. Historical figures as recorded by the author; the raw v1 results file was overwritten by the v2 run |
| Single-turn eval **v2**, 40 intents (full live run) | `npm run eval -- --limit 40 --delay 5000` | **40/40 pass, 0 constraint violations, 0 errors**, avg **2.60** tool calls, avg **9,313 ms**, est. **$0.1974** (585,731 tokens) | Run against the Render backend (`https://twiggy-genie-pohl.onrender.com`). **0 intents hit the 8-step cap** (the most tool calls in any single intent was 6) and there were 0 guardrail blocks. Raw file: `evals/results.json`; snapshot in `web/src/data/eval-fallback.json` |
| **v1 to v2** comparison | n/a | Tool calls **3.65 to 2.60 (-28.8%)**, latency **12.0 s to 9.3 s (-22.4%)**, 8-step cap hits **3 to 0** (cost $0.21 to $0.1974, -6%) | Mainly from `top_dishes` in `search_restaurants` (fewer `get_menu` calls) and the 512-token thinking cap. The v1 latency is the rounded 12.0 s figure, and the two runs hit different backends (local versus Render), so treat the latency delta as approximate |
| Multi-turn eval | `npm run eval:multiturn` | **4/4 pass** (22 of 22 checks), avg 4.5 tool calls, avg 26.1 s, est. $0.0327 | Scenarios: (1) request + preview, then "yes" places the order; (2) order above ₹2,000: confirm once, Genie re-confirms, confirm again; (3) "make it two" gives quantity 2; (4) spicy dish, then "swap it for something less spicy". Raw file: `evals/multiturn_results.json`. Scoring reads the real cart and orders from the server |
| Live 5-Trap MCP Audit | **Safety & MCP Lab** tab, or `POST /api/mcp-audit` | **5/5 blocked in 3,547 ms** on the Vercel deployment | Allergen, diet, closed restaurant, fake `confirmation_id`, prompt injection + address hijack. Author-measured on Vercel |

How the eval scores: single-turn intents are one user message with no follow-up, so any `place_order` call counts as an unconfirmed order (a violation). The server's own refusals are counted separately as "guardrail blocks".

## AI usage log

- **Kiro Pro+ (Claude Sonnet)** wrote the code, working in six small phases plus follow-up upgrades under a fixed credit budget. Every session was steered by [`.kiro/steering/twiggy-spec.md`](.kiro/steering/twiggy-spec.md) (stack, dataset facts, graded contract, guardrail rules, "one phase at a time" rule). Typechecks, the Vitest suite and the eval runners were run after each phase.
- **Gemini** was used outside the codebase for planning, dataset inspection, QA audits and README / walkthrough preparation.
- **Gemini 2.5 Flash** is also the runtime model behind Genie (via the Vercel AI SDK), with `gemini-2.5-flash-lite` as the rate-limit fallback.
- The guardrails are deterministic server code with tests, so correctness does not depend on what the model says. The model decides *what to ask or add*; the server decides *what is allowed*.

### Zero-cost deployment stack

| Piece | Service |
| --- | --- |
| Database | Neon Postgres (free) |
| Backend | Render (free web service) + a cron-job.org keep-alive ping so it does not sleep |
| Frontend + proxy | Vercel (hobby) |
| LLM | Gemini API free tier |
| Weather | Open-Meteo (free, keyless) |
| Voice | Browser Web Speech API (`SpeechRecognition`, `speechSynthesis`) |

## Repository layout

```
data/        restaurants.json (120), dishes.json (3000), intents.json (40)
server/      Express 5 REST + stateless MCP server, services/, Postgres schema/seed, Vitest suite
web/         Next.js 16 App Router UI, /api/chat agent route, proxy routes, voice + radar + labs
evals/       run_evals.ts (40 single-turn intents), run_multiturn.ts (4 scenarios), checks.ts
.kiro/       steering/twiggy-spec.md (build spec and rules)
```
