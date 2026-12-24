import { app } from "./app.js";

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`Twiggy server listening on :${port} (REST /api, MCP /mcp)`));