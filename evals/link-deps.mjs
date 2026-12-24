// Reuses web/node_modules instead of installing a second copy: evals/node_modules -> ../web/node_modules.
import { existsSync, symlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";

const link = fileURLToPath(new URL("./node_modules", import.meta.url));
const target = fileURLToPath(new URL("../web/node_modules", import.meta.url));

if (!existsSync(target)) {
  console.error("web/node_modules not found. Run `npm install` in web/ first.");
  process.exit(1);
}
if (!existsSync(link)) symlinkSync(target, link, "junction");