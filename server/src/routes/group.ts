import { Router } from "express";
import { z } from "zod";
import { ensureSchema } from "../db/ensureSchema.js";
import { requireAuth } from "../lib/auth.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { createGroup, getGroup, mergeGroup, setGuestItem } from "../services/group.js";
import { sendResult } from "./http.js";

export const groupRouter = Router();

// First-use schema check: group tables are created if the deploy skipped `npm run migrate`.
groupRouter.use(async (_req, _res, next) => {
  try { await ensureSchema(); next(); } catch (e) { next(e); }
});

// Guests need no account, so cap how fast one IP can write to a group.
const guestLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: Number(process.env.GROUP_ITEMS_RATE_MAX ?? 300) });

const createSchema = z.strictObject({ restaurant_id: z.string().trim().min(1).max(10).optional() });
const itemSchema = z.strictObject({
  guest_name: z.string().trim().min(1).max(60),
  dish_id: z.string().trim().min(1).max(10),
  quantity: z.number().int().min(0).max(20),
});

/** Host (auth): create a group for an open restaurant, or for the restaurant in their cart. */
groupRouter.post("/", requireAuth, async (req, res) => {
  const b = createSchema.parse(req.body ?? {});
  sendResult(res, await createGroup(req.userId!, b.restaurant_id), 201);
});

/** Public: group metadata, restaurant, menu, everyone's items, per-person subtotals and the grand total. */
groupRouter.get("/:code", async (req, res) => sendResult(res, await getGroup(String(req.params.code))));

/** Public: a guest sets their quantity of a dish (0 removes it). Host's diet, allergens and open status are enforced. */
groupRouter.post("/:code/items", guestLimiter, async (req, res) => {
  const b = itemSchema.parse(req.body);
  sendResult(res, await setGuestItem(String(req.params.code), b.guest_name, b.dish_id, b.quantity));
});

/** Host only (auth): merge all items into the host's cart and mark the group MERGED. */
groupRouter.post("/:code/merge", requireAuth, async (req, res) => sendResult(res, await mergeGroup(req.userId!, String(req.params.code))));
