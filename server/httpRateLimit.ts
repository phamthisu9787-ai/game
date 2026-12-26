import type { NextFunction, Request, Response } from 'express';

export interface HttpRateLimitRule {
  /** Prefix of req.path this rule applies to ('/' matches everything). */
  pathPrefix: string;
  /** Max requests per IP inside one window. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter for plain HTTP requests, keyed by client IP.
 * The first matching rule wins, so put the strictest rules first.
 * Socket.IO events already have their own limits; this only covers HTTP.
 */
export function createHttpRateLimiter(rules: HttpRateLimitRule[]) {
  const buckets = new Map<string, Bucket>();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, 60_000);
  sweep.unref();

  return function httpRateLimit(req: Request, res: Response, next: NextFunction) {
    const rule = rules.find((r) => req.path.startsWith(r.pathPrefix));
    if (!rule) return next();

    const now = Date.now();
    const key = `${rule.pathPrefix}|${req.ip ?? 'unknown'}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + rule.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > rule.max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ ok: false, error: 'Too many requests' });
      return;
    }
    next();
  };
}
