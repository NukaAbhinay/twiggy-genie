/** Shapes returned by POST /api/mcp-audit and rendered in the Safety & MCP Lab. */
export interface AuditCall { request: unknown; response: unknown }

export interface AuditTrap {
  id: string;
  title: string;
  passed: boolean;
  latency_ms: number;
  /** Exact code from the server (for example ALLERGEN_CONFLICT) or the JSON-RPC / validation error that rejected the call. */
  server_code: string;
  summary: string;
  /** The real JSON-RPC requests and (trimmed) responses exchanged with /mcp. */
  raw_response: AuditCall[];
}

export interface AuditResult {
  passed: number;
  total: number;
  total_ms: number;
  endpoint: string;
  traps: AuditTrap[];
}
