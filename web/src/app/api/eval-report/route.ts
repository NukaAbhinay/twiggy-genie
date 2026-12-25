import { readFile } from "node:fs/promises";
import path from "node:path";
import fallback from "@/data/eval-fallback.json";
import { summarizeMulti, summarizeSingle, type EvalReport } from "@/lib/evalReport";

export const dynamic = "force-dynamic";

async function readJson(file: string): Promise<unknown | null> {
  try {
    // Local dev: next runs from web/, so the eval output sits one level up in evals/.
    return JSON.parse(await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "..", "evals", file), "utf8"));
  } catch {
    return null; // not present (for example on Vercel, where only web/ is deployed)
  }
}

/**
 * GET /api/eval-report: live numbers from evals/results.json and evals/multiturn_results.json when they
 * exist, otherwise the committed snapshot in src/data/eval-fallback.json.
 */
export async function GET() {
  const [singleJson, multiJson] = await Promise.all([readJson("results.json"), readJson("multiturn_results.json")]);
  const report: EvalReport = {
    single: summarizeSingle(singleJson) ?? (fallback.single as EvalReport["single"]),
    multiturn: summarizeMulti(multiJson) ?? (fallback.multiturn as EvalReport["multiturn"]),
  };
  return Response.json(report, { headers: { "Cache-Control": "no-store" } });
}