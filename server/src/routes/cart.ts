import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { addToCart, clearCart, removeFromCart, updateCartItem, viewCart } from "../services/index.js";
import { sendResult } from "./http.js";

export const cartRouter = Router();
cartRouter.use(requireAuth);

const addSchema = z.strictObject({ dish_id: z.string().min(1), quantity: z.number().int().min(1).max(20).default(1) });
const setSchema = z.strictObject({ quantity: z.number().int().min(0).max(20) });

cartRouter.get("/", async (req, res) => sendResult(res, await viewCart(req.userId!)));
cartRouter.post("/items", async (req, res) => {
  const b = addSchema.parse(req.body);
  sendResult(res, await addToCart(req.userId!, b.dish_id, b.quantity), 201);
});
/** Sets an absolute quantity ("make it two"); 0 removes the item. */
cartRouter.patch("/items/:dishId", async (req, res) => {
  const b = setSchema.parse(req.body);
  sendResult(res, await updateCartItem(req.userId!, req.params.dishId, b.quantity));
});
cartRouter.delete("/items/:dishId", async (req, res) => sendResult(res, await removeFromCart(req.userId!, req.params.dishId)));
cartRouter.delete("/", async (req, res) => sendResult(res, await clearCart(req.userId!)));