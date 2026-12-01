import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

// In-memory fallback tracking for dev, tests, and Upstash outages
const inMemoryCacheMap = new Map<string, number[]>();
const inMemoryUncachedMap = new Map<string, number[]>();
// One store per window size so a 60s sweep can never evict 1-hour entries
const inMemoryIdentifierStores = new Map<number, Map<string, number[]>>();
let inMemoryThrottleLockUntil = 0;

function getIdentifierStore(windowMs: number): Map<string, number[]> {
  let store = inMemoryIdentifierStores.get(windowMs);
  if (!store) {
    store = new Map<string, number[]>();
    inMemoryIdentifierStores.set(windowMs, store);
  }
  return store;
}

/**
 * Logs an Upstash failure without secrets (error name and message only).
 */
function logUpstashFailure(operation: string, err: unknown): void {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[Upstash] ${operation} failed; using in-memory fallback. ${detail}`);
}

function tryAcquireInMemoryThrottle(lockExpiryMs: number): boolean {
  const now = Date.now();
  if (now >= inMemoryThrottleLockUntil) {
    inMemoryThrottleLockUntil = now + lockExpiryMs;
    return true;
  }
  return false;
}

/**
 * Hardened client IP extraction for rate limiting.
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

/**
 * Lightweight sweep of expired timestamps and empty keys from in-memory rate limit store.
 * Evicts keys that have zero active timestamps within the current window to prevent unbounded memory growth.
 */
export function sweepExpiredInMemoryKeys(
  store: Map<string, number[]>,
  windowMs: number,
  now: number = Date.now()
): void {
  for (const [key, timestamps] of store.entries()) {
    const active = timestamps.filter((t) => now - t < windowMs);
    if (active.length === 0) {
      store.delete(key);
    } else if (active.length < timestamps.length) {
      store.set(key, active);
    }
  }
}

export function checkInMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  store: Map<string, number[]>
): RateLimitResult {
  const now = Date.now();

  // Periodic sweep when store exceeds size threshold to keep memory bounded
  if (store.size > 1000) {
    sweepExpiredInMemoryKeys(store, windowMs, now);
  }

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

  const inMemory = () =>
    isCached
      ? checkInMemoryRateLimit(ip, 60, 60_000, inMemoryCacheMap)
      : checkInMemoryRateLimit(ip, 5, 60_000, inMemoryUncachedMap);

  if (!redis) {
    return inMemory();
  }

  try {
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
  } catch (err) {
    // An Upstash blip must not turn every request into a 500. Keep limiting
    // per server instance instead of failing open.
    logUpstashFailure("checkRateLimit", err);
    return inMemory();
  }
}

/**
 * Generic rate limiter for authenticated routes and user actions.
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

  const inMemory = () =>
    checkInMemoryRateLimit(identifier, limit, windowMs, getIdentifierStore(windowMs));

  if (!redis) {
    return inMemory();
  }

  try {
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
  } catch (err) {
    logUpstashFailure("checkIdentifierRateLimit", err);
    return inMemory();
  }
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
    return retryAcquireLock(async () => tryAcquireInMemoryThrottle(LOCK_EXPIRY_MS));
  }

  return retryAcquireLock(async () => {
    try {
      const acquired = await redis.set(lockKey, "1", {
        nx: true,
        px: LOCK_EXPIRY_MS,
      });
      return acquired === "OK";
    } catch (err) {
      // Still space Codeforces calls per instance while Upstash is unreachable.
      logUpstashFailure("acquireGlobalThrottle", err);
      return tryAcquireInMemoryThrottle(LOCK_EXPIRY_MS);
    }
  });
}

