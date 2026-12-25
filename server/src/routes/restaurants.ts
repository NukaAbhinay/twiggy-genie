import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { dietSchema } from "../lib/profile.js";
import { getMenu, searchRestaurants } from "../services/index.js";
import { sendResult } from "./http.js";

export const restaurantsRouter = Router();
restaurantsRouter.use(requireAuth);

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const querySchema = z.object({
  city: z.string().trim().min(1),
  cuisine: z.string().trim().min(1),
  diet: dietSchema,
  max_price: z.coerce.number().int().positive(),
  min_rating: z.coerce.number().min(0).max(5),
  max_eta: z.coerce.number().int().positive(),
  open_only: bool,
  query: z.string().trim().min(1),
  dish_query: z.string().trim().min(1),
  limit: z.coerce.number().int().min(1).max(25),
}).partial();

restaurantsRouter.get("/", async (req, res) => {
  sendResult(res, await searchRestaurants(req.userId!, querySchema.parse(req.query)));
});

restaurantsRouter.get("/:id/menu", async (req, res) => {
  sendResult(res, await getMenu(req.userId!, req.params.id));
});