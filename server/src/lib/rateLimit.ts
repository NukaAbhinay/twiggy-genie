import type { RequestHandler } from "express";

/** Small fixed-window in-memory limiter keyed by client IP. No dependency, resets on restart. */
export function createRateLimiter(opts: { windowMs: number; max: number }): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);

    const key = req.ip ?? "unknown";
    let h = hits.get(key);
    if (!h || h.resetAt <= now) { h = { count: 0, resetAt: now + opts.windowMs }; hits.set(key, h); }
    h.count++;

    const retryAfter = Math.max(1, Math.ceil((h.resetAt - now) / 1000));
    res.setHeader("RateLimit-Limit", String(opts.max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, opts.max - h.count)));
    res.setHeader("RateLimit-Reset", String(retryAfter));
    if (h.count > opts.max) {
      res.setHeader("Retry-After", String(retryAfter));
      return void res.status(429).json({ error: "rate_limited", retry_after_seconds: retryAfter });
    }
    next();
  };
}