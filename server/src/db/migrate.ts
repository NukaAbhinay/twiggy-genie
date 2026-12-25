import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const sql = await readFile(fileURLToPath(new URL("./schema.sql", import.meta.url)), "utf8");
await pool.query(sql);
console.log("Migration applied: restaurants, dishes, users, carts, orders, group orders.");
await pool.end();
