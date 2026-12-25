import { app } from "./app.js";
import { ensureSchema } from "./db/ensureSchema.js";

// Startup check: make sure every table (including group orders) exists. Idempotent; a failure is logged and retried on first use.
await ensureSchema().catch((e) => console.error("Schema check failed:", e));

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`Twiggy server listening on :${port} (REST /api, MCP /mcp)`));