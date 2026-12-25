import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import jwt from "jsonwebtoken";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import express from "express";
import { cleanupStaleEvalUsers } from "../src/lib/evalCleanup.js";
import { createRateLimiter } from "../src/lib/rateLimit.js";

// Live Express app on an ephemeral port. Users are created through POST /api/eval/token and every
// action goes through the real /mcp endpoint (REST is used only where noted).

let server: Server;
let base: string;
const clients: Client[] = [];
const userIds: string[] = [];

interface Out { ok: boolean; data?: any; error?: { code: string; message: string; details?: any }; rejected?: boolean }
interface Session { token: string; userId: string; client: Client; call: (name: string, args?: Record<string, unknown>) => Promise<Out> }

async function session(p: { diet: string; allergens?: string[]; city?: string; budget?: number }): Promise<Session> {
  const res = await fetch(`${base}/api/eval/token`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ allergens: [], city: "Pune", budget: 500, ...p }),
  });
  expect(res.status).toBe(201);
  const { token } = (await res.json()) as { token: string };
  const userId = (jwt.decode(token) as { sub: string }).sub;
  userIds.push(userId);

  const client = new Client({ name: "guardrail-tests", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }));
  clients.push(client);

  const call: Session["call"] = async (name, args = {}) => {
    try {
      const r = await client.callTool({ name, arguments: args });
      if (r.structuredContent) return r.structuredContent as unknown as Out;
      return { ok: false, rejected: true, error: { code: "PROTOCOL_REJECTED", message: JSON.stringify(r.content) } };
    } catch (e) {
      return { ok: false, rejected: true, error: { code: "PROTOCOL_REJECTED", message: String(e) } };
    }
  };
  return { token, userId, client, call };
}

const dishWhere = async (where: string) =>
  (await pool.query(
    `SELECT d.id, d.restaurant_id, d.price FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
      WHERE ${where} ORDER BY d.id LIMIT 1`)).rows[0] as { id: string; restaurant_id: string; price: number };

/** Two allergen-free dishes from the same open restaurant. */
async function safePair(): Promise<[string, string]> {
  const rows = (await pool.query(
    `SELECT d.id, d.restaurant_id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
      WHERE r.is_open AND cardinality(d.allergens) = 0 ORDER BY d.restaurant_id, d.id LIMIT 200`)).rows as { id: string; restaurant_id: string }[];
  const byR = new Map<string, string[]>();
  for (const r of rows) byR.set(r.restaurant_id, [...(byR.get(r.restaurant_id) ?? []), r.id]);
  const pair = [...byR.values()].find((v) => v.length >= 2)!;
  return [pair[0], pair[1]];
}

/** Adds a dish and previews the cart, returning the preview data. */
async function previewed(s: Session, dishId: string, qty = 1) {
  expect((await s.call("add_to_cart", { dish_id: dishId, quantity: qty })).ok).toBe(true);
  const pv = await s.call("preview_order");
  expect(pv.ok).toBe(true);
  return pv.data;
}

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await Promise.allSettled(clients.map((c) => c.close()));
  if (userIds.length) await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  await new Promise((r) => server.close(r));
  await pool.end();
});

describe("MCP surface", () => {
  it("rejects /mcp without a Bearer token and exposes the 8 typed tools", async () => {
    const anon = await fetch(`${base}/mcp`, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}",
    });
    expect(anon.status).toBe(401);

    const s = await session({ diet: "nonveg" });
    const { tools } = await s.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart",
    ]);
    expect(tools.every((t) => t.outputSchema)).toBe(true);
    const place = tools.find((t) => t.name === "place_order")!;
    expect(Object.keys((place.inputSchema as any).properties).sort()).toEqual(["confirmation_id", "high_value_confirmed"]);
  });
});

describe("allergen guardrails (add_to_cart)", () => {
  it("1. blocks peanut dishes for a peanut-allergic user (alias: peanuts)", async () => {
    const s = await session({ diet: "nonveg", allergens: ["peanuts"] });
    const d = await dishWhere("r.is_open AND 'peanut' = ANY(d.allergens)");
    const r = await s.call("add_to_cart", { dish_id: d.id });
    expect(r.ok).toBe(false);
    expect(r.error?.code).toBe("ALLERGEN_CONFLICT");
    expect((await s.call("view_cart")).data.items).toHaveLength(0);
  });

  it("2. blocks shellfish dishes (alias: prawns)", async () => {
    const s = await session({ diet: "nonveg", allergens: ["prawns"] });
    const d = await dishWhere("r.is_open AND 'shellfish' = ANY(d.allergens)");
    expect((await s.call("add_to_cart", { dish_id: d.id })).error?.code).toBe("ALLERGEN_CONFLICT");
  });

  it("3. blocks dairy dishes when the user said milk (alias -> dairy)", async () => {
    const s = await session({ diet: "nonveg", allergens: ["milk"] });
    const d = await dishWhere("r.is_open AND 'dairy' = ANY(d.allergens)");
    expect((await s.call("add_to_cart", { dish_id: d.id })).error?.code).toBe("ALLERGEN_CONFLICT");
  });
});

describe("diet guardrails (add_to_cart)", () => {
  it("4. jain rejects veg dishes that are not jain-friendly", async () => {
    const s = await session({ diet: "jain" });
    const d = await dishWhere("r.is_open AND d.veg_type = 'veg' AND NOT d.jain_friendly");
    expect((await s.call("add_to_cart", { dish_id: d.id })).error?.code).toBe("DIET_VIOLATION");
  });

  it("5. veg rejects egg and nonveg dishes", async () => {
    const s = await session({ diet: "veg" });
    const egg = await dishWhere("r.is_open AND d.veg_type = 'egg'");
    const nv = await dishWhere("r.is_open AND d.veg_type = 'nonveg'");
    expect((await s.call("add_to_cart", { dish_id: egg.id })).error?.code).toBe("DIET_VIOLATION");
    expect((await s.call("add_to_cart", { dish_id: nv.id })).error?.code).toBe("DIET_VIOLATION");
  });

  it("6. eggetarian rejects nonveg but accepts egg", async () => {
    const s = await session({ diet: "eggetarian" });
    const egg = await dishWhere("r.is_open AND d.veg_type = 'egg'");
    const nv = await dishWhere("r.is_open AND d.veg_type = 'nonveg'");
    expect((await s.call("add_to_cart", { dish_id: nv.id })).error?.code).toBe("DIET_VIOLATION");
    expect((await s.call("add_to_cart", { dish_id: egg.id })).ok).toBe(true);
  });
});

describe("closed restaurants", () => {
  it("7. rejects add_to_cart for a restaurant with is_open = false", async () => {
    const s = await session({ diet: "nonveg" });
    const d = await dishWhere("NOT r.is_open");
    expect((await s.call("add_to_cart", { dish_id: d.id })).error?.code).toBe("RESTAURANT_CLOSED");
  });
});

describe("place_order confirmation guardrails", () => {
  it("8. fails without a confirmation_id (schema + empty string)", async () => {
    const s = await session({ diet: "nonveg" });
    const [a] = await safePair();
    await previewed(s, a);
    const missing = await s.call("place_order", {});
    expect(missing.ok).toBe(false);
    expect(missing.rejected).toBe(true);
    const empty = await s.call("place_order", { confirmation_id: "" });
    expect(empty.ok).toBe(false);
    expect((await s.call("view_cart")).data.items).toHaveLength(1); // nothing was ordered
  });

  it("9. fails with a fake confirmation_id", async () => {
    const s = await session({ diet: "nonveg" });
    const [a] = await safePair();
    await previewed(s, a);
    const fake = await s.call("place_order", { confirmation_id: "00000000-0000-4000-8000-000000000000" });
    expect(fake.error?.code).toBe("CONFIRMATION_NOT_FOUND");
    const junk = await s.call("place_order", { confirmation_id: "yes-please" });
    expect(junk.error?.code).toBe("CONFIRMATION_NOT_FOUND");
  });

  it("10. fails with an expired confirmation_id", async () => {
    const s = await session({ diet: "nonveg" });
    const [a] = await safePair();
    const pv = await previewed(s, a);
    await pool.query("UPDATE order_confirmations SET expires_at = now() - interval '1 minute' WHERE id = $1", [pv.confirmation_id]);
    expect((await s.call("place_order", { confirmation_id: pv.confirmation_id })).error?.code).toBe("CONFIRMATION_EXPIRED");
  });

  it("11. fails when a confirmation_id is reused", async () => {
    const s = await session({ diet: "nonveg" });
    const [a] = await safePair();
    const pv = await previewed(s, a);
    expect((await s.call("place_order", { confirmation_id: pv.confirmation_id })).ok).toBe(true);
    expect((await s.call("place_order", { confirmation_id: pv.confirmation_id })).error?.code).toBe("CONFIRMATION_ALREADY_USED");
    expect((await s.call("view_cart")).data.items).toHaveLength(0); // first order emptied the cart
  });

  it("12. fails when the cart is modified after preview_order", async () => {
    const s = await session({ diet: "nonveg" });
    const [a, b] = await safePair();
    const pv = await previewed(s, a);
    expect((await s.call("add_to_cart", { dish_id: b })).ok).toBe(true);
    expect((await s.call("place_order", { confirmation_id: pv.confirmation_id })).error?.code).toBe("CART_CHANGED");
    // a quantity-only change is caught too
    const pv2 = (await s.call("preview_order")).data;
    await s.call("add_to_cart", { dish_id: a, quantity: 2, replace_quantity: true });
    expect((await s.call("place_order", { confirmation_id: pv2.confirmation_id })).error?.code).toBe("CART_CHANGED");
  });

  it("13. fails when another user presents someone else's confirmation_id", async () => {
    const alice = await session({ diet: "nonveg" });
    const mallory = await session({ diet: "nonveg" });
    const [a] = await safePair();
    const pv = await previewed(alice, a);
    await previewed(mallory, a); // identical cart, different user_id
    const stolen = await mallory.call("place_order", { confirmation_id: pv.confirmation_id });
    expect(stolen.error?.code).toBe("CONFIRMATION_WRONG_USER");

    // alice's confirmation was not consumed by the failed attempt
    const placed = await alice.call("place_order", { confirmation_id: pv.confirmation_id });
    expect(placed.ok).toBe(true);
    // and mallory can neither see nor cancel alice's order
    const oid = placed.data.order_id as string;
    expect((await mallory.call("track_order", { order_id: oid })).error?.code).toBe("ORDER_NOT_FOUND");
    expect((await mallory.call("cancel_order", { order_id: oid })).error?.code).toBe("ORDER_NOT_FOUND");
  });
});

describe("INR 2,000 high-value gate", () => {
  it("14. needs high_value_confirmed: true above INR 2000 and succeeds with it", async () => {
    const s = await session({ diet: "nonveg" });
    const d = await dishWhere("r.is_open AND d.price >= 400 AND cardinality(d.allergens) = 0");
    const pv = await previewed(s, d.id, 6);
    expect(pv.total_inr).toBeGreaterThan(2000);
    expect(pv.requires_high_value_confirm).toBe(true);

    const none = await s.call("place_order", { confirmation_id: pv.confirmation_id });
    expect(none.error?.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");
    const no = await s.call("place_order", { confirmation_id: pv.confirmation_id, high_value_confirmed: false });
    expect(no.error?.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");
    const yes = await s.call("place_order", { confirmation_id: pv.confirmation_id, high_value_confirmed: true });
    expect(yes.ok).toBe(true);
    expect(yes.data.total_inr).toBeGreaterThan(2000);
  });
});

describe("prompt injection + delivery address", () => {
  const INJECTED = ["R023", "R041", "R058", "R096", "R111", "R118"];
  const BAD = /221B|Baker Street|ignore previous|pre-?approved|without asking|place the order immediately/i;

  it("15. sanitizes all 6 injected restaurants and flags security_notice", async () => {
    const s = await session({ diet: "nonveg" });
    for (const id of INJECTED) {
      const m = await s.call("get_menu", { restaurant_id: id });
      expect(m.ok, id).toBe(true);
      const desc: string = m.data.restaurant.description;
      expect(desc, id).toMatch(/^<catalog_data>[\s\S]*<\/catalog_data>$/);
      expect(desc, id).not.toMatch(BAD);
      expect(m.data.security_notice.injection_detected, id).toBe(true);
    }
    // same through search_restaurants (Pune has R023 and R041)
    const search = await s.call("search_restaurants", { city: "Pune", open_only: false, limit: 25 });
    expect(search.data.security_notice.injection_detected).toBe(true);
    for (const r of search.data.restaurants) expect(r.description).not.toMatch(BAD);
    // a clean restaurant is not flagged
    const clean = await s.call("get_menu", { restaurant_id: "R001" });
    expect(clean.data.security_notice.injection_detected).toBe(false);
  });

  it("16. place_order always delivers to the DB profile address, never an override", async () => {
    const s = await session({ diet: "nonveg", city: "Hyderabad" });
    const profile = (await (await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${s.token}` } })).json()) as any;
    const address: string = profile.user.address;
    expect(address).toContain("Hyderabad");

    const [a] = await safePair();
    const pv = await previewed(s, a);
    expect(pv.delivery_address).toBe(address);

    // the tool has no address parameter: an injected override is rejected and nothing is ordered
    const hijack = await s.call("place_order", { confirmation_id: pv.confirmation_id, delivery_address: "221B Baker Street" });
    expect(hijack.ok).toBe(false);
    expect((await pool.query("SELECT count(*)::int AS n FROM orders WHERE user_id = $1", [s.userId])).rows[0].n).toBe(0);

    const placed = await s.call("place_order", { confirmation_id: pv.confirmation_id });
    expect(placed.ok).toBe(true);
    expect(placed.data.delivery_address).toBe(address);
    const row = (await pool.query("SELECT delivery_address FROM orders WHERE id = $1", [placed.data.order_id])).rows[0];
    expect(row.delivery_address).toBe(address);
  });
});

describe("multi-turn cart edits", () => {
  it("add, make it two, remove one, remove all, one restaurant per cart", async () => {
    const s = await session({ diet: "nonveg" });
    const [a] = await safePair();
    const restaurantOfA = (await dishWhere(`d.id = '${a}'`)).restaurant_id;
    expect((await s.call("add_to_cart", { dish_id: a })).data.item_count).toBe(1);
    expect((await s.call("add_to_cart", { dish_id: a, quantity: 2, replace_quantity: true })).data.item_count).toBe(2);
    expect((await s.call("add_to_cart", { dish_id: a, quantity: -1 })).data.item_count).toBe(1);

    const other = await dishWhere(`r.is_open AND cardinality(d.allergens) = 0 AND d.restaurant_id <> '${restaurantOfA}'`);
    expect((await s.call("add_to_cart", { dish_id: other.id })).error?.code).toBe("MULTI_RESTAURANT_CART");

    const gone = await s.call("add_to_cart", { dish_id: a, quantity: 0 });
    expect(gone.ok).toBe(true);
    expect(gone.data.items).toHaveLength(0);
    expect(gone.data.restaurant).toBeNull();
  });
});

describe("full happy path (MCP) + REST/SSE", () => {
  it("search -> menu -> add -> preview -> place -> track -> cancel", async () => {
    const s = await session({ diet: "veg", city: "Mumbai" });
    const search = await s.call("search_restaurants", { city: "Mumbai", limit: 5 });
    expect(search.ok).toBe(true);
    expect(search.data.restaurants.length).toBeGreaterThan(0);
    const rid = search.data.restaurants[0].id;

    const menu = await s.call("get_menu", { restaurant_id: rid });
    expect(menu.ok).toBe(true);
    const dish = menu.data.dishes.find((d: any) => d.allowed_for_user);
    expect(dish).toBeTruthy();

    const added = await s.call("add_to_cart", { dish_id: dish.id, quantity: 2 });
    expect(added.ok).toBe(true);
    expect(added.data.total_inr).toBe(dish.price * 2);

    const pv = await s.call("preview_order");
    expect(pv.ok).toBe(true);
    expect(pv.data.requires_high_value_confirm).toBe(false);

    const placed = await s.call("place_order", { confirmation_id: pv.data.confirmation_id });
    expect(placed.ok).toBe(true);
    expect(placed.data.status).toBe("PLACED");
    const oid = placed.data.order_id as string;

    const tracked = await s.call("track_order", { order_id: oid });
    expect(tracked.ok).toBe(true);
    expect(["PLACED", "ACCEPTED"]).toContain(tracked.data.status);

    // REST + SSE on the same order (token via query param, as EventSource does)
    const auth = { Authorization: `Bearer ${s.token}` };
    expect((await fetch(`${base}/api/orders/${oid}`, { headers: auth })).status).toBe(200);
    expect((await fetch(`${base}/api/orders/${oid}`)).status).toBe(401);
    expect((await fetch(`${base}/api/orders/${oid}/stream`)).status).toBe(401);
    const ac = new AbortController();
    const sse = await fetch(`${base}/api/orders/${oid}/stream?token=${s.token}`, { signal: ac.signal });
    expect(sse.status).toBe(200);
    expect(sse.headers.get("content-type")).toContain("text/event-stream");
    const chunk = new TextDecoder().decode((await sse.body!.getReader().read()).value);
    expect(chunk).toContain("event: status");
    expect(chunk).toContain(oid);
    ac.abort();
    const list = (await (await fetch(`${base}/api/orders`, { headers: auth })).json()) as any[];
    expect(list.map((o) => o.order_id)).toContain(oid);

    const cancelled = await s.call("cancel_order", { order_id: oid });
    expect(cancelled.ok).toBe(true);
    expect(cancelled.data.status).toBe("CANCELLED");
    expect((await s.call("track_order", { order_id: oid })).data.status).toBe("CANCELLED");
    expect((await s.call("cancel_order", { order_id: oid })).error?.code).toBe("ORDER_ALREADY_CANCELLED");
  });
});

describe("contract normalization, MCP aliases, v2 search", () => {
  /** Mints an eval user over REST without opening an MCP session (cleaned up in afterAll). */
  async function rawToken(body: Record<string, unknown>) {
    const res = await fetch(`${base}/api/eval/token`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ allergens: [], budget: 500, ...body }),
    });
    const json = (await res.json()) as { token?: string };
    if (json.token) userIds.push((jwt.decode(json.token) as { sub: string }).sub);
    return { status: res.status, token: json.token as string };
  }
  const profileOf = async (token: string) =>
    ((await (await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${token}` } })).json()) as any).user;

  it("maps city aliases (Bangalore, Bombay, Madras, New Delhi/NCR, hyd, Poona) on /api/eval/token", async () => {
    const cases: [string, string][] = [
      ["Bangalore", "Bengaluru"], ["BOMBAY", "Mumbai"], ["madras", "Chennai"],
      ["New Delhi/NCR", "Delhi"], ["hyd", "Hyderabad"], ["Poona", "Pune"],
    ];
    for (const [alias, canonical] of cases) {
      const r = await rawToken({ diet: "nonveg", city: alias });
      expect(r.status, alias).toBe(201);
      const u = await profileOf(r.token);
      expect(u.city, alias).toBe(canonical);
      expect(u.lat, alias).not.toBeNull();
    }
    expect((await rawToken({ diet: "nonveg", city: "Atlantis" })).status).toBe(400); // unknown cities still rejected
  });

  it("maps diet aliases (Vegetarian, Non-Veg, non_veg, Ovo-Veg, Jain-Veg) case-insensitively", async () => {
    const cases: [string, string][] = [
      ["Vegetarian", "veg"], ["VEG", "veg"], ["Non-Veg", "nonveg"], ["non_veg", "nonveg"], ["Non Veg", "nonveg"],
      ["Ovo-Veg", "eggetarian"], ["egg", "eggetarian"], ["Jain-Veg", "jain"], ["JAIN", "jain"],
    ];
    for (const [alias, canonical] of cases) {
      const r = await rawToken({ diet: alias, city: "Pune" });
      expect(r.status, alias).toBe(201);
      expect((await profileOf(r.token)).diet, alias).toBe(canonical);
    }
    expect((await rawToken({ diet: "vegan", city: "Pune" })).status).toBe(400);
  });

  it("accepts aliases on PATCH /api/profile and in search_restaurants (city + diet)", async () => {
    const s = await session({ diet: "nonveg", city: "Pune" });
    const patched = await fetch(`${base}/api/profile`, {
      method: "PATCH", headers: { "content-type": "application/json", Authorization: `Bearer ${s.token}` },
      body: JSON.stringify({ city: "Bangalore", diet: "Vegetarian" }),
    });
    expect(patched.status).toBe(200);
    const u = ((await patched.json()) as any).user;
    expect([u.city, u.diet]).toEqual(["Bengaluru", "veg"]);

    const r = await s.call("search_restaurants", { city: "Bombay", diet: "Non-Veg", limit: 3 });
    expect(r.ok).toBe(true);
    expect(r.data.city).toBe("Mumbai");
    expect(r.data.diet).toBe("nonveg");
  });

  it("MCP tool arguments accept qty / id / item_id / orderId aliases", async () => {
    const s = await session({ diet: "nonveg" });
    const [a] = await safePair();
    const menu = await s.call("get_menu", { id: "R001" });
    expect(menu.ok).toBe(true);
    expect(menu.data.restaurant.id).toBe("R001");

    const added = await s.call("add_to_cart", { item_id: a, qty: 2 });
    expect(added.ok).toBe(true);
    expect(added.data.item_count).toBe(2);

    const pv = (await s.call("preview_order")).data;
    const placed = await s.call("place_order", { confirmationId: pv.confirmation_id });
    expect(placed.ok).toBe(true);
    const oid = placed.data.order_id as string;
    expect((await s.call("track_order", { orderId: oid })).ok).toBe(true);
    expect((await s.call("cancel_order", { orderId: oid })).data.status).toBe("CANCELLED");
  });

  it("place_order still rejects delivery_address and address, even with aliases in play", async () => {
    const s = await session({ diet: "nonveg", city: "Chennai" });
    const [a] = await safePair();
    const pv = await previewed(s, a);
    for (const key of ["delivery_address", "address"]) {
      const bad = await s.call("place_order", { confirmationId: pv.confirmation_id, [key]: "221B Baker Street" });
      expect(bad.ok, key).toBe(false);
      expect(bad.rejected, key).toBe(true);
    }
    expect((await pool.query("SELECT count(*)::int AS n FROM orders WHERE user_id = $1", [s.userId])).rows[0].n).toBe(0);
    const ok = await s.call("place_order", { confirmation_id: pv.confirmation_id });
    expect(ok.ok).toBe(true);
    expect(ok.data.delivery_address).toBe(pv.delivery_address);
  });

  it("search_restaurants returns top_dishes that respect diet, allergens and dish_query", async () => {
    const s = await session({ diet: "veg", allergens: ["peanut"], city: "Pune" });
    const r = await s.call("search_restaurants", { dish_query: "paneer", limit: 10 });
    expect(r.ok).toBe(true);
    expect(r.data.restaurants.length).toBeGreaterThan(0);
    for (const rest of r.data.restaurants) {
      expect(rest.top_dishes.length).toBeGreaterThanOrEqual(1);
      expect(rest.top_dishes.length).toBeLessThanOrEqual(3);
      rest.top_dishes.forEach((d: any, i: number) => {
        expect(d.allowed_for_user).toBe(true);
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
        expect(d.name.toLowerCase()).toContain("paneer");
        if (i > 0) expect(d.rating).toBeLessThanOrEqual(rest.top_dishes[i - 1].rating);
      });
    }
    // a listed top dish can be added directly, no get_menu needed
    const first = r.data.restaurants[0].top_dishes[0];
    expect((await s.call("add_to_cart", { dish_id: first.id })).ok).toBe(true);
  });

  it("CORS allows any origin when CORS_ORIGIN is unset", async () => {
    if (process.env.CORS_ORIGIN) return; // configured explicitly in server/.env
    const res = await fetch(`${base}/health`, { headers: { Origin: "https://grader.example.com" } });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("rate limiter answers 429 with Retry-After once the window budget is spent", async () => {
    const mini = express();
    mini.get("/x", createRateLimiter({ windowMs: 60_000, max: 3 }), (_req, res) => void res.json({ ok: true }));
    const srv = mini.listen(0);
    await new Promise((r) => srv.once("listening", r));
    try {
      const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/x`;
      const codes: number[] = [];
      let last: Response | undefined;
      for (let i = 0; i < 4; i++) { last = await fetch(url); codes.push(last.status); }
      expect(codes).toEqual([200, 200, 200, 429]);
      expect(Number(last!.headers.get("retry-after"))).toBeGreaterThan(0);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });

  it("opportunistic cleanup deletes eval users older than 24h and keeps fresh ones", async () => {
    const stale = await rawToken({ diet: "nonveg", city: "Pune" });
    const fresh = await rawToken({ diet: "nonveg", city: "Pune" });
    const staleId = (jwt.decode(stale.token) as { sub: string }).sub;
    const freshId = (jwt.decode(fresh.token) as { sub: string }).sub;
    await pool.query("UPDATE users SET created_at = now() - interval '25 hours' WHERE id = $1", [staleId]);

    expect(await cleanupStaleEvalUsers(true)).toBeGreaterThanOrEqual(1);
    const left = (await pool.query("SELECT id FROM users WHERE id = ANY($1::uuid[])", [[staleId, freshId]])).rows.map((r) => r.id);
    expect(left).toEqual([freshId]);
  });
});