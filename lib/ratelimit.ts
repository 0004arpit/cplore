import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

// In-memory fallback tracking for dev and tests
const inMemoryCacheMap = new Map<string, number[]>();
const inMemoryUncachedMap = new Map<string, number[]>();
let inMemoryThrottleLockUntil = 0;

/**
 * Hardened client IP extraction for rate limiting and B1.
 * Platform gating: edge headers like `x-vercel-forwarded-for` and `x-real-ip`
 * are only trusted when running in a trusted edge environment (`process.env.VERCEL`).
 * Arbitrary headers like `x-vercel-ip` or `cf-connecting-ip` are ignored to prevent
 * header spoofing by untrusted clients.
 * Rightmost IP in `x-forwarded-for` is used as closest hop fallback.
 */
export function getClientIp(headers: Headers): string {
  const isVercel = Boolean(process.env.VERCEL);

  if (isVercel) {
    const vercelFwd = headers.get("x-vercel-forwarded-for")?.trim();
    if (vercelFwd) {
      const ips = vercelFwd.split(",").map((s) => s.trim()).filter(Boolean);
      if (ips.length > 0) return ips[ips.length - 1];
    }
    const realIp = headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const ips = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ips.length > 0) {
      return ips[ips.length - 1]; // Rightmost proxy hop
    }
  }

  return "127.0.0.1";
}

/**
 * Pure helper to compute environment-based Redis key prefix.
 */
export function getPrefix(env?: string): string {
  return (env ?? process.env.VERCEL_ENV) === "production" ? "prod:" : "dev:";
}

/**
 * Pure helper to construct Redis key for IP rate limiter.
 */
export function getRateLimitKey(prefix: string, isCached: boolean, ip: string): string {
  return `${prefix}ratelimit:${isCached ? "cached" : "uncached"}:${ip}`;
}

/**
 * Pure helper to construct Redis key for global Codeforces throttle.
 */
export function getThrottleKey(prefix: string): string {
  return `${prefix}lock:cf_throttle`;
}

/**
 * Pure helper to calculate window reset in seconds.
 */
export function calculateWindowReset(
  firstTimestamp: number,
  windowMs: number,
  now: number
): number {
  return Math.max(0, Math.ceil((firstTimestamp + windowMs - now) / 1000));
}

/**
 * Pure retry loop for acquiring lock with timeout.
 */
export async function retryAcquireLock(
  tryAcquire: () => Promise<boolean>,
  maxWaitMs = 10_000,
  pollIntervalMs = 250,
  sleepFn: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const acquired = await tryAcquire();
    if (acquired) return true;
    await sleepFn(pollIntervalMs);
  }
  return false;
}

export function checkInMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  store: Map<string, number[]>
): RateLimitResult {
  const now = Date.now();
  const timestamps = (store.get(key) ?? []).filter((t) => now - t < windowMs);

  if (timestamps.length >= limit) {
    return {
      success: false,
      limit,
      remaining: 0,
      reset: calculateWindowReset(timestamps[0], windowMs, now),
    };
  }

  timestamps.push(now);
  store.set(key, timestamps);

  return {
    success: true,
    limit,
    remaining: limit - timestamps.length,
    reset: Math.ceil(windowMs / 1000),
  };
}

export function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const isProd = process.env.VERCEL_ENV === "production";

  // Request-time check: throw in production if Upstash credentials are missing
  if (isProd && (!url || !token)) {
    throw new Error(
      "Upstash Redis configuration missing in production (UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN required)"
    );
  }

  if (!url || !token) {
    return null;
  }

  return new Redis({ url, token });
}

/**
 * Checks per-IP rate limit:
 * - Uncached lookups: 5 requests per minute
 * - Cached reads: 60 requests per minute
 */
export async function checkRateLimit(
  ip: string,
  isCached: boolean
): Promise<RateLimitResult> {
  const redis = getRedisClient();
  const prefix = getPrefix();

  if (!redis) {
    // In-memory fallback
    if (isCached) {
      return checkInMemoryRateLimit(ip, 60, 60_000, inMemoryCacheMap);
    } else {
      return checkInMemoryRateLimit(ip, 5, 60_000, inMemoryUncachedMap);
    }
  }

  const ratelimiter = new Ratelimit({
    redis,
    limiter: isCached
      ? Ratelimit.slidingWindow(60, "60 s")
      : Ratelimit.slidingWindow(5, "60 s"),
    prefix: `${prefix}ratelimit:${isCached ? "cached" : "uncached"}`,
  });

  const result = await ratelimiter.limit(ip);
  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    reset: Math.max(0, Math.ceil((result.reset - Date.now()) / 1000)),
  };
}

/**
 * Generic rate limiter for authenticated routes and user actions (B4).
 * Dev/fallback uses in-memory sliding window; production uses Upstash sliding window.
 */
export async function checkIdentifierRateLimit(
  identifier: string,
  limit: number,
  windowSeconds = 60
): Promise<RateLimitResult> {
  const redis = getRedisClient();
  const prefix = getPrefix();
  const windowMs = windowSeconds * 1000;

  if (!redis) {
    return checkInMemoryRateLimit(identifier, limit, windowMs, inMemoryCacheMap);
  }

  const ratelimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
    prefix: `${prefix}ratelimit:auth`,
  });

  const result = await ratelimiter.limit(identifier);
  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    reset: Math.max(0, Math.ceil((result.reset - Date.now()) / 1000)),
  };
}

/**
 * Global Codeforces throttle:
 * Redis SET lock:cf_throttle 1 NX PX 2100.
 * Poll every 250ms for up to 10s. If lock cannot be acquired -> returns false.
 */
export async function acquireGlobalThrottle(): Promise<boolean> {
  const redis = getRedisClient();
  const prefix = getPrefix();
  const lockKey = getThrottleKey(prefix);
  const LOCK_EXPIRY_MS = 2100;

  if (!redis) {
    // In-memory mutex for dev/test
    return retryAcquireLock(async () => {
      const now = Date.now();
      if (now >= inMemoryThrottleLockUntil) {
        inMemoryThrottleLockUntil = now + LOCK_EXPIRY_MS;
        return true;
      }
      return false;
    });
  }

  return retryAcquireLock(async () => {
    const acquired = await redis.set(lockKey, "1", {
      nx: true,
      px: LOCK_EXPIRY_MS,
    });
    return acquired === "OK";
  });
}

