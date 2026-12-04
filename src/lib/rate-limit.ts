interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Simple sliding/fixed-window in-memory rate limiter for auth endpoints.
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  if (buckets.size > 500) {
    for (const [k, v] of buckets.entries()) {
      if (now >= v.resetAt) buckets.delete(k);
    }
  }
  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  if (existing.count > maxAttempts) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - existing.count),
    retryAfterSeconds,
  };
}

export async function clearRateLimit(key: string): Promise<void> {
  buckets.delete(key);
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (redisUrl && redisToken) {
    try {
      await fetch(`${redisUrl.replace(/\/$/, '')}/del/${encodeURIComponent(`rl:${key}`)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${redisToken}` },
        signal: AbortSignal.timeout(2500),
      });
    } catch {
      // ignore Redis cleanup failure
    }
  }
}

/**
 * Distributed rate limiter using Upstash Redis REST when configured
 * (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN), falling back to in-memory buckets.
 */
export async function checkRateLimitDistributed(
  key: string,
  maxAttempts: number,
  windowMs: number
): Promise<RateLimitResult> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (redisUrl && redisToken) {
    try {
      const ttlSeconds = Math.max(1, Math.ceil(windowMs / 1000));
      const res = await fetch(`${redisUrl.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(2500),
        body: JSON.stringify([
          ['INCR', `rl:${key}`],
          ['EXPIRE', `rl:${key}`, ttlSeconds, 'NX'],
          ['TTL', `rl:${key}`],
        ]),
      });
      if (res.ok) {
        const data = (await res.json()) as Array<{ result?: number }>;
        const count = Number(data?.[0]?.result ?? 1);
        const ttl = Number(data?.[2]?.result ?? ttlSeconds);
        const retryAfterSeconds = ttl > 0 ? ttl : ttlSeconds;
        if (count > maxAttempts) {
          return { allowed: false, remaining: 0, retryAfterSeconds };
        }
        return {
          allowed: true,
          remaining: Math.max(0, maxAttempts - count),
          retryAfterSeconds,
        };
      }
    } catch {
      // Fall back to in-memory limiter if Upstash is unreachable
    }
  }

  return checkRateLimit(key, maxAttempts, windowMs);
}
