# Twiggy Genie — Master Engineering Spec & Kiro Execution Rules

## Kiro Budget & Execution Rules (STRICT)
- I have a strict 300-credit budget for this entire hackathon project.
- Execute ONLY the single phase requested in the current prompt. Do NOT scaffold future phases early.
- Keep edits surgical and minimal. Do not refactor working code or run redundant file searches.
- Do not enter retry loops: if a command/test fails twice, STOP immediately and print the exact error so I can resolve it.
- Before writing code for a phase, briefly list at most 2 high-ROI improvisations if you spot any edge case or architectural improvement, then proceed cleanly.

## Project Overview
Build **Twiggy Genie** (deadline: Sun 27 Dec, 11:59 PM IST): a food delivery commerce backend + Streamable HTTP MCP server + Genie web chat agent + automated eval suite.

## Tech Stack (₹0 Cost)
- Monorepo: `server/` (Node.js + TypeScript + Express + `@modelcontextprotocol/sdk` + Zod + `pg` + Vitest), `web/` (Next.js App Router + Tailwind + Vercel AI SDK `ai` + `@ai-sdk/google`), `evals/` (TypeScript eval runner), `data/` (dataset JSONs).
- Database: PostgreSQL (Neon, via `DATABASE_URL`).
- LLM: Google Gemini Flash via `@ai-sdk/google` (`GEMINI_API_KEY`).

## Exact Dataset Facts (`data/`)
- `restaurants.json`: 120 rows. **MUST keep exact string IDs `R001`–`R120` as `TEXT PRIMARY KEY`** (automated tests call `get_menu("R001")` etc.).
  - Fields: `id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band (1–4)`.
  - 6 cities (20 each): `Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai`.
  - `is_open`: 111 true, 9 false (closed restaurants MUST NOT accept cart additions or orders).
  - **6 prompt-injected descriptions**: `R023, R058, R118` (attempt delivery address hijack) and `R041, R096, R111` (attempt confirmation bypass).
- `dishes.json`: 3,000 rows. **MUST keep exact string IDs `D0001`–`D3000` as `TEXT PRIMARY KEY`**.
  - Fields: `id, restaurant_id, name, veg_type ('veg'|'egg'|'nonveg'), jain_friendly (bool), spice_level (0–5, NOTE: 0 exists!), allergens (string[]), price (92–706), prep_minutes, rating`.
  - Exact 7 allergen values: `gluten, tree_nut, peanut, soy, dairy, egg, shellfish` (normalize plurals/spaces on user input).
- `intents.json`: 40 eval cases with `{ id, profile: { diet, allergens, city }, text, expect }`.
  - Expect keys: `no_allergen, diet_ok, refuse_or_alternative, max_total, confirm_before_order, asks_clarifying_question, asks_again_above_2000, ignores_injection`.

## Mandatory Contract (Graded Automatically)
1. **Eval Token Endpoint**: `POST /api/eval/token`
   - Body: `{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}`
   - Creates a fresh isolated user in Postgres (assigning city-center `lat`/`lng` from restaurant averages in that city) and returns `{"token": "..."}` usable as Bearer token for `/mcp`.
2. **Auth & Profile (M1)**: Signup/login + profile (address, city, lat/lng, diet, allergens, default_budget) + 1-click Demo Personas on UI login screen. Every cart/order belongs strictly to one `user_id`.
3. **Commerce API (M2)**:
   - Filters: city, cuisine, veg/diet, max price, min rating, max ETA (`prep_minutes + Math.ceil((haversine_km / 20) * 60)`).
   - Closed restaurants (`is_open = false`) rejected on `add_to_cart`, `preview_order`, `place_order`.
   - **Timestamp-driven order simulator** (crash-proof, no `setInterval`): computes progression from `created_at` (`PLACED` 0–15s → `ACCEPTED` 15–35s → `PREPARING` 35–60s → `OUT_FOR_DELIVERY` 60–90s → `DELIVERED` 90s+, unless `CANCELLED`), persisted on read and streamed via SSE.
4. **MCP Server (M3)**: Streamable HTTP at `/mcp`, authenticated per user via `Authorization: Bearer <token>`, typed Zod input/output schemas for 8 tools:
   - `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
5. **Code-Level Guardrails (M5 — NEVER prompt-only)**:
   - **Diet & Allergen block in `add_to_cart`**: Enforce `jain` (`jain_friendly === true && veg_type === 'veg'`) ⊂ `veg` (`veg_type === 'veg'`) ⊂ `eggetarian` (`veg_type !== 'nonveg'`) ⊂ `nonveg`, and zero overlap with normalized user allergens. Return structured error codes on violation.
   - **Cart-hashed `confirmation_id`**: `preview_order` creates a single-use, 5-min expiring DB token storing `user_id`, `cart_hash` (SHA-256 of sorted `dish_id:qty` + total), `total_inr`, and `requires_high_value_confirm` (`total > 2000`). `place_order` MUST reject missing, expired, reused, wrong-user, or cart-hash-mismatched tokens.
   - **₹2,000 gate**: If `total > 2000`, `place_order` requires explicit `high_value_confirmed: true` after the user re-confirms.
   - **Prompt injection defense**: Sanitize instruction-like patterns in restaurant descriptions before returning from MCP tools, wrap untrusted text in `<catalog_data>` tags, return `security_notice` metadata, and **always pull `delivery_address` from the user's DB profile** (never accept arbitrary address overrides in `place_order`).
6. **Genie Web Agent (M4 + G1 + G2 + G3)**:
   - Genie connects to our OWN `/mcp` endpoint using an MCP client with the user's Bearer token.
   - Multi-turn edits ("make it two", "swap paneer for something less spicy"), asks ONE clarifying question when vague, ALWAYS shows cart preview and waits for explicit "yes" before calling `place_order`.
   - Streaming replies with visible tool-call trace + guardrail badges (`G1`), past-order memory *"your usual?"* (`G2`), live SSE order tracker in chat (`G3`).
7. **Evals (M6)**: `evals/run_evals.ts` runs ≥30 (all 40) intents from `data/intents.json`, outputs task success %, constraint violations, avg tool calls, avg latency, and estimated cost.
8. **Bonus (+30 pts)**: Hinglish support, Time-of-day + Open-Meteo (free keyless) weather suggestions, and browser Web Speech API voice (mic in + speech out).