import "dotenv/config";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { pool } from "./db/pool.js";
import { mcpRouter } from "./mcp/server.js";
import { authRouter } from "./routes/auth.js";
import { cartRouter } from "./routes/cart.js";
import { evalRouter } from "./routes/eval.js";
import { ordersRouter } from "./routes/orders.js";
import { profileRouter } from "./routes/profile.js";
import { restaurantsRouter } from "./routes/restaurants.js";

export const app = express();
app.use(cors({ origin: (process.env.CORS_ORIGIN ?? "http://localhost:3000").split(","), exposedHeaders: ["Mcp-Session-Id"] }));
app.use(express.json({ limit: "100kb" }));

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "up" });
  } catch {
    res.status(503).json({ status: "degraded", db: "down" });
  }
});

app.use("/api/auth", authRouter);
app.use("/api/profile", profileRouter);
app.use("/api/eval", evalRouter);
app.use("/api/restaurants", restaurantsRouter);
app.use("/api/cart", cartRouter);
app.use("/api/orders", ordersRouter);
app.use("/mcp", mcpRouter);

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    return void res.status(400).json({ error: "validation_error", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  }
  console.error(err);
  res.status(500).json({ error: "internal_error" });
};
app.use(onError);