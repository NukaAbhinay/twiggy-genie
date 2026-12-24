import { readFile } from "node:fs/promises";
import type pg from "pg";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

interface Restaurant {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
}
interface Dish {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
}

const load = async <T>(file: string): Promise<T[]> =>
  JSON.parse(await readFile(fileURLToPath(new URL(`../../../data/${file}`, import.meta.url)), "utf8"));

/** Multi-row upsert in chunks (keeps parameter count well under the pg 65535 limit). */
async function upsert<T extends object>(
  client: pg.PoolClient, table: string, cols: (keyof T & string)[], rows: T[], chunk = 500,
) {
  const updates = cols.filter((c) => c !== "id").map((c) => `${c} = EXCLUDED.${c}`).join(", ");
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = part.map((r) => {
      const ph = cols.map((c) => { params.push(r[c]); return `$${params.length}`; });
      return `(${ph.join(", ")})`;
    });
    await client.query(
      `INSERT INTO ${table} (${cols.join(", ")}) VALUES ${values.join(", ")}
       ON CONFLICT (id) DO UPDATE SET ${updates}`,
      params,
    );
  }
}

const restaurants = await load<Restaurant>("restaurants.json");
const dishes = await load<Dish>("dishes.json");

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await upsert(client, "restaurants",
    ["id", "name", "city", "cuisine", "description", "lat", "lng", "rating", "open_hours", "is_open", "price_band"],
    restaurants);
  await upsert(client, "dishes",
    ["id", "restaurant_id", "name", "veg_type", "jain_friendly", "spice_level", "allergens", "price", "prep_minutes", "rating"],
    dishes);
  await client.query("COMMIT");
  const { rows } = await client.query(
    "SELECT (SELECT count(*) FROM restaurants) AS restaurants, (SELECT count(*) FROM dishes) AS dishes",
  );
  console.log("Seeded:", rows[0]);
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  client.release();
  await pool.end();
}
