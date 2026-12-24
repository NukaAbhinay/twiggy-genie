import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAuthOrQueryToken } from "../lib/auth.js";
import { cancelOrder, listOrders, placeOrder, previewOrder, trackOrder } from "../services/index.js";
import { sendResult } from "./http.js";

export const ordersRouter = Router();

const STREAM_INTERVAL_MS = 3000;

/**
 * SSE order tracker. Pushes the order's status immediately and then every 3s until it is DELIVERED
 * or CANCELLED. Defined before the router-wide requireAuth because it also accepts ?token= (EventSource).
 */
ordersRouter.get("/:id/stream", requireAuthOrQueryToken, async (req, res) => {
  const userId = req.userId!;
  const orderId = req.params.id as string;
  const first = await trackOrder(userId, orderId);
  if (!first.ok) return void sendResult(res, first);

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  let timer: NodeJS.Timeout | undefined;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(timer);
    res.write("event: end\ndata: {}\n\n");
    res.end();
  };
  const push = (order: { is_final: boolean }) => {
    res.write(`event: status\ndata: ${JSON.stringify(order)}\n\n`);
    if (order.is_final) finish();
  };
  push(first.data);
  if (done) return;
  timer = setInterval(async () => {
    try {
      const r = await trackOrder(userId, orderId);
      if (done) return;
      if (r.ok) push(r.data); else finish();
    } catch {
      finish();
    }
  }, STREAM_INTERVAL_MS);
  req.on("close", () => { done = true; clearInterval(timer); });
});

ordersRouter.use(requireAuth);

// No delivery address field exists: the address is always read from the user's profile.
const placeSchema = z.strictObject({
  confirmation_id: z.string().min(1),
  high_value_confirmed: z.boolean().optional(),
});

ordersRouter.post("/preview", async (req, res) => sendResult(res, await previewOrder(req.userId!)));
ordersRouter.post("/", async (req, res) => {
  const b = placeSchema.parse(req.body);
  sendResult(res, await placeOrder(req.userId!, b.confirmation_id, b.high_value_confirmed === true), 201);
});
ordersRouter.get("/", async (req, res) => sendResult(res, await listOrders(req.userId!)));
ordersRouter.get("/:id", async (req, res) => sendResult(res, await trackOrder(req.userId!, req.params.id)));
ordersRouter.post("/:id/cancel", async (req, res) => sendResult(res, await cancelOrder(req.userId!, req.params.id)));