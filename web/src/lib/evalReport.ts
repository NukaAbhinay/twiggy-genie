/** Shapes shared by /api/eval-report and the Safety Lab scorecard. */
export interface SingleSummary {
  source: "live" | "static";
  intents_run: number;
  passed: number;
  success_rate: number;
  violation_events: number;
  violating_intents: number;
  violation_rate: number;
  guardrail_blocks?: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  tokens_total?: number;
  estimated_cost_usd: number;
  model?: string;
  generated_at?: string;
}

export interface MultiSummary {
  source: "live" | "static";
  scenarios: number;
  passed: number;
  success_rate: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  estimated_cost_usd: number;
  model?: string;
  generated_at?: string;
  items: { name: string; passed: boolean; checks_passed: number; checks_total: number }[];
}

export interface EvalReport { single: SingleSummary | null; multiturn: MultiSummary | null }

/** Reads evals/results.json (written by `npm run eval`). */
export function summarizeSingle(j: any): SingleSummary | null {
  const s = j?.summary;
  if (!s?.task_success) return null;
  return {
    source: "live",
    intents_run: s.intents_run,
    passed: s.task_success.passed,
    success_rate: s.task_success.rate,
    violation_events: s.constraint_violations?.events ?? 0,
    violating_intents: s.constraint_violations?.intents_affected ?? 0,
    violation_rate: s.constraint_violations?.rate ?? 0,
    guardrail_blocks: s.guardrail_blocks,
    avg_tool_calls: s.avg_tool_calls,
    avg_latency_ms: s.avg_latency_ms,
    tokens_total: s.tokens?.total,
    estimated_cost_usd: s.estimated_cost_usd,
    model: j.meta?.model,
    generated_at: j.meta?.generated_at,
  };
}

/** Reads evals/multiturn_results.json (written by `npm run eval:multiturn`). */
export function summarizeMulti(j: any): MultiSummary | null {
  const s = j?.summary;
  if (!s || !Array.isArray(j.scenarios)) return null;
  return {
    source: "live",
    scenarios: s.scenarios,
    passed: s.passed,
    success_rate: s.rate,
    avg_tool_calls: s.avg_tool_calls,
    avg_latency_ms: s.avg_latency_ms,
    estimated_cost_usd: s.estimated_cost_usd,
    model: j.meta?.model,
    generated_at: j.meta?.generated_at,
    items: j.scenarios.map((x: any) => ({
      name: x.name,
      passed: !!x.passed,
      checks_passed: (x.checks ?? []).filter((c: any) => c.pass).length,
      checks_total: (x.checks ?? []).length,
    })),
  };
}