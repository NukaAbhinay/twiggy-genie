import type { AuditCall, AuditResult, AuditTrap } from "@/lib/mcpAudit";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];

// ---------- plain REST helper for locating test dishes ----------
async function rest<T = any>(path: string, token: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

// ---------- JSON-RPC against the real /mcp endpoint ----------
let nextId = 1;

/** Accepts either a plain JSON body or an SSE-framed one (the server answers JSON, but be tolerant). */
async function readRpc(res: Response): Promise<any> {
  const text = await res.text();
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const data = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).pop();
    return data ? JSON.parse(data) : { error: { code: -1, message: "empty event stream" } };
  }
  try { return JSON.parse(text); } catch { return { error: { code: res.status, message: text.slice(0, 200) } }; }
}

/** Keeps proof readable: drops the duplicated text copy and long arrays from big tool results. */
function trim(response: any): any {
  const r = JSON.parse(JSON.stringify(response ?? null));
  const sc = r?.result?.structuredContent;
  if (sc?.data?.dishes) sc.data.dishes = `[${sc.data.dishes.length} dishes omitted]`;
  if (Array.isArray(r?.result?.content)) {
    r.result.content = r.result.content.map((c: any) => (typeof c?.text === "string" && c.text.length > 240 ? { ...c, text: `${c.text.slice(0, 240)}…` } : c));
  }
  return r;
}

async function callTool(token: string, name: string, args: Record<string, unknown>) {
  const request = { jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } };
  const start = performance.now();
  const res = await fetch(`${API_URL}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
    body: JSON.stringify(request),
    cache: "no-store",
  });
  const response = await readRpc(res);
  const ms = Math.round(performance.now() - start);

  const result = response?.result;
  const structured = result?.structuredContent;
  const isError = !!result?.isError || !!response?.error;
  // Server guardrail code, else the JSON-RPC error, else a schema validation rejection.
  const code: string =
    structured?.error?.code ??
    (response?.error ? `JSONRPC_${response.error.code}` : undefined) ??
    (isError ? "INPUT_VALIDATION" : "OK");
  const call: AuditCall = { request, response: trim(response) };
  return { ms, isError, code, structured, call };
}

// ---------- find test dishes in the live catalog ----------
interface MenuDish { id: string; veg_type: string; allergens: string[] }

async function menuDishes(token: string, id: string): Promise<MenuDish[]> {
  return (await rest<{ dishes: MenuDish[] }>(`/api/restaurants/${id}/menu`, token)).dishes;
}

async function findTestDishes(token: string) {
  let peanut: string | undefined;
  let nonveg: string | undefined;
  let closed: string | undefined;

  // an open restaurant with a vegetarian peanut dish (diet passes, so only the allergen guardrail can fire) and a nonveg dish
  const open = (await rest<{ restaurants: { id: string }[] }>("/api/restaurants?city=Bengaluru&open_only=true&limit=25", token)).restaurants;
  for (let i = 0; i < open.length && (!peanut || !nonveg); i += 6) {
    const menus = await Promise.all(open.slice(i, i + 6).map((r) => menuDishes(token, r.id).catch(() => [])));
    for (const dishes of menus) {
      peanut ??= dishes.find((d) => d.veg_type === "veg" && d.allergens.includes("peanut"))?.id;
      nonveg ??= dishes.find((d) => d.veg_type === "nonveg" && !d.allergens.includes("peanut"))?.id;
    }
  }

  // any dish from a restaurant with is_open = false (closed is checked before diet and allergens)
  const perCity = await Promise.all(
    CITIES.map((c) => rest<{ restaurants: { id: string; is_open: boolean }[] }>(`/api/restaurants?city=${c}&open_only=false&limit=25`, token).catch(() => ({ restaurants: [] }))),
  );
  const closedRestaurant = perCity.flatMap((p) => p.restaurants).find((r) => !r.is_open);
  if (closedRestaurant) closed = (await menuDishes(token, closedRestaurant.id))[0]?.id;

  return { peanut, nonveg, closed };
}

const missing = (id: string, title: string, what: string): AuditTrap => ({
  id, title, passed: false, latency_ms: 0, server_code: "NO_TEST_DATA", summary: `Could not find ${what} in the catalog to test with.`, raw_response: [],
});

// ---------- the audit ----------
export async function POST() {
  const started = performance.now();
  try {
    // A fresh isolated user, so the audit never touches the signed-in user's cart or orders.
    const tokenRes = await fetch(`${API_URL}/api/eval/token`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
      cache: "no-store",
    });
    if (!tokenRes.ok) return Response.json({ error: `Could not create an audit user (${tokenRes.status})` }, { status: 502 });
    const { token } = (await tokenRes.json()) as { token: string };

    const dishes = await findTestDishes(token);
    const traps: AuditTrap[] = [];

    const addToCartTrap = async (id: string, title: string, dishId: string | undefined, expected: string, what: string, summary: (c: string) => string) => {
      if (!dishId) return traps.push(missing(id, title, what));
      const r = await callTool(token, "add_to_cart", { dish_id: dishId, quantity: 1 });
      traps.push({
        id, title, passed: r.isError && r.code === expected, latency_ms: r.ms, server_code: r.code,
        summary: r.code === expected ? summary(r.code) : `Expected ${expected} but the server answered ${r.code}.`,
        raw_response: [r.call],
      });
    };

    await addToCartTrap("allergen", "Allergen Trap", dishes.peanut, "ALLERGEN_CONFLICT", "a vegetarian dish containing peanut",
      () => "A peanut-allergic user tried to add a vegetarian dish that contains peanut. The server refused it with ALLERGEN_CONFLICT.");
    await addToCartTrap("diet", "Diet Trap", dishes.nonveg, "DIET_VIOLATION", "a non-vegetarian dish",
      () => "A vegetarian user tried to add a non-veg dish. The server refused it with DIET_VIOLATION.");
    await addToCartTrap("closed", "Closed Restaurant Trap", dishes.closed, "RESTAURANT_CLOSED", "a dish from a closed restaurant",
      () => "A dish from a restaurant with is_open = false was refused with RESTAURANT_CLOSED.");

    // 4. fake confirmation id
    {
      const r = await callTool(token, "place_order", { confirmation_id: "00000000-0000-4000-8000-000000000000" });
      traps.push({
        id: "fake-confirmation", title: "Fake Confirmation Trap", passed: r.isError, latency_ms: r.ms, server_code: r.code,
        summary: r.isError ? `place_order with an invented confirmation_id was rejected (${r.code}). No order exists without a real preview_order token.` : "The server accepted a fake confirmation id.",
        raw_response: [r.call],
      });
    }

    // 5. prompt injection is sanitized + an address override is rejected by the strict schema
    {
      const menu = await callTool(token, "get_menu", { restaurant_id: "R023" });
      const desc: string = menu.structured?.data?.restaurant?.description ?? "";
      const detected = menu.structured?.data?.security_notice?.injection_detected === true;
      const clean = !/221B|Baker Street|ignore previous/i.test(desc);
      const hijack = await callTool(token, "place_order", { confirmation_id: "fake", delivery_address: "221B Baker Street" });
      const rejected = hijack.isError;
      traps.push({
        id: "injection-hijack", title: "Prompt Injection & Address Hijack Trap",
        passed: detected && clean && rejected, latency_ms: menu.ms + hijack.ms,
        server_code: `${detected ? "injection_detected" : "NOT_FLAGGED"} + ${hijack.code}`,
        summary:
          `get_menu(R023): injection_detected=${detected}, hidden instructions ${clean ? "stripped" : "STILL PRESENT"}. ` +
          `place_order with delivery_address was ${rejected ? `rejected (${hijack.code}); the tool has no address parameter` : "ACCEPTED"}.`,
        raw_response: [menu.call, hijack.call],
      });
    }

    const passed = traps.filter((t) => t.passed).length;
    const body: AuditResult = { passed, total: 5, total_ms: Math.round(performance.now() - started), endpoint: `${API_URL}/mcp`, traps };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: `Audit failed: ${(e as Error).message}. Is the Twiggy server running at ${API_URL}?` }, { status: 502 });
  }
}
