import { describe, it, expect, vi } from "vitest";
import {
  getPrefix,
  getRateLimitKey,
  getThrottleKey,
  calculateWindowReset,
  retryAcquireLock,
  checkInMemoryRateLimit,
  sweepExpiredInMemoryKeys,
  getClientIp,
} from "../lib/ratelimit";

describe("ratelimit pure logic", () => {
  it("getPrefix returns 'prod:' for production and 'dev:' otherwise", () => {
    expect(getPrefix("production")).toBe("prod:");
    expect(getPrefix("development")).toBe("dev:");
    expect(getPrefix("preview")).toBe("dev:");
    expect(getPrefix(undefined)).toBe("dev:");
  });

  it("getRateLimitKey constructs correct prefixed keys for cached and uncached", () => {
    expect(getRateLimitKey("dev:", true, "1.2.3.4")).toBe("dev:ratelimit:cached:1.2.3.4");
    expect(getRateLimitKey("prod:", false, "1.2.3.4")).toBe("prod:ratelimit:uncached:1.2.3.4");
  });

  it("getThrottleKey constructs correct lock key", () => {
    expect(getThrottleKey("dev:")).toBe("dev:lock:cf_throttle");
    expect(getThrottleKey("prod:")).toBe("prod:lock:cf_throttle");
  });

  it("calculateWindowReset returns ceiling seconds remaining or zero", () => {
    const windowMs = 60_000;
    const firstTs = 10_000;
    // 30s elapsed -> 30s remaining
    expect(calculateWindowReset(firstTs, windowMs, 40_000)).toBe(30);
    // 59.1s elapsed -> 0.9s remaining -> rounds up to 1
    expect(calculateWindowReset(firstTs, windowMs, 69_100)).toBe(1);
    // 60s or more elapsed -> 0
    expect(calculateWindowReset(firstTs, windowMs, 75_000)).toBe(0);
  });
});

describe("getClientIp (Hardened Platform-Gated Extraction)", () => {
  it("when VERCEL is true: prioritizes x-vercel-forwarded-for over x-real-ip and ignores spoofed x-vercel-ip / cf-connecting-ip", () => {
    vi.stubEnv("VERCEL", "1");
    const h = new Headers({
      "x-vercel-ip": "198.51.100.99",
      "cf-connecting-ip": "198.51.100.98",
      "x-vercel-forwarded-for": "198.51.100.1, 198.51.100.2",
      "x-real-ip": "198.51.100.3",
      "x-forwarded-for": "198.51.100.4",
    });
    // Should pick rightmost from x-vercel-forwarded-for
    expect(getClientIp(h)).toBe("198.51.100.2");
    vi.unstubAllEnvs();
  });

  it("when VERCEL is true: falls back to x-real-ip if x-vercel-forwarded-for is missing", () => {
    vi.stubEnv("VERCEL", "1");
    const h = new Headers({
      "x-real-ip": "198.51.100.3",
      "x-forwarded-for": "198.51.100.4",
    });
    expect(getClientIp(h)).toBe("198.51.100.3");
    vi.unstubAllEnvs();
  });

  it("when VERCEL is NOT set: ignores spoofed edge headers and uses rightmost x-forwarded-for", () => {
    vi.unstubAllEnvs();
    delete process.env.VERCEL;
    const h = new Headers({
      "x-vercel-ip": "1.1.1.1",
      "cf-connecting-ip": "2.2.2.2",
      "x-vercel-forwarded-for": "3.3.3.3",
      "x-real-ip": "4.4.4.4",
      "x-forwarded-for": "5.5.5.5, 6.6.6.6",
    });
    // Neither x-vercel-* nor x-real-ip nor cf-connecting-ip trusted outside Vercel
    expect(getClientIp(h)).toBe("6.6.6.6");
  });

  it("picks the rightmost IP in x-forwarded-for to prevent leftmost spoofing", () => {
    delete process.env.VERCEL;
    const h = new Headers({
      "x-forwarded-for": "1.2.3.4, 203.0.113.195, 198.51.100.77",
    });
    expect(getClientIp(h)).toBe("198.51.100.77");
  });

  it("handles whitespace and trailing commas in x-forwarded-for", () => {
    delete process.env.VERCEL;
    const h = new Headers({
      "x-forwarded-for": "1.2.3.4 , 198.51.100.88 ,  ",
    });
    expect(getClientIp(h)).toBe("198.51.100.88");
  });

  it("falls back to 127.0.0.1 when headers are empty or missing", () => {
    delete process.env.VERCEL;
    const h1 = new Headers();
    expect(getClientIp(h1)).toBe("127.0.0.1");

    const h2 = new Headers({
      "x-forwarded-for": "",
    });
    expect(getClientIp(h2)).toBe("127.0.0.1");
  });
});

describe("ratelimit locks and in-memory fallback", () => {

  it("retryAcquireLock succeeds immediately if lock is free", async () => {
    const tryAcquire = vi.fn().mockResolvedValue(true);
    const sleepFn = vi.fn().mockResolvedValue(undefined);

    const acquired = await retryAcquireLock(tryAcquire, 1000, 50, sleepFn);
    expect(acquired).toBe(true);
    expect(tryAcquire).toHaveBeenCalledTimes(1);
    expect(sleepFn).not.toHaveBeenCalled();
  });

  it("retryAcquireLock retries and succeeds on subsequent attempt", async () => {
    let callCount = 0;
    const tryAcquire = vi.fn().mockImplementation(async () => {
      callCount++;
      return callCount === 3;
    });
    const sleepFn = vi.fn().mockResolvedValue(undefined);

    const acquired = await retryAcquireLock(tryAcquire, 1000, 50, sleepFn);
    expect(acquired).toBe(true);
    expect(tryAcquire).toHaveBeenCalledTimes(3);
    expect(sleepFn).toHaveBeenCalledTimes(2);
  });

  it("retryAcquireLock times out and returns false if lock remains held", async () => {
    const tryAcquire = vi.fn().mockResolvedValue(false);
    let virtualNow = 0;
    const sleepFn = vi.fn().mockImplementation(async (ms: number) => {
      virtualNow += ms;
      vi.spyOn(Date, "now").mockReturnValue(virtualNow);
    });

    vi.spyOn(Date, "now").mockReturnValue(0);
    const acquired = await retryAcquireLock(tryAcquire, 500, 100, sleepFn);

    expect(acquired).toBe(false);
    expect(tryAcquire).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("simulates Redis SET NX PX behavior with fake client", async () => {
    let lockHolder: string | null = null;
    let lockExpiresAt = 0;

    const fakeRedis = {
      set: async (key: string, val: string, opts: { nx?: boolean; px?: number }) => {
        const now = Date.now();
        if (opts.nx && lockHolder && now < lockExpiresAt) {
          return null; // Key already exists
        }
        lockHolder = val;
        lockExpiresAt = now + (opts.px ?? 2100);
        return "OK";
      },
    };

    // Client 1 acquires lock
    const res1 = await fakeRedis.set("test:lock", "1", { nx: true, px: 2100 });
    expect(res1).toBe("OK");

    // Client 2 attempts while held -> null
    const res2 = await fakeRedis.set("test:lock", "1", { nx: true, px: 2100 });
    expect(res2).toBeNull();
  });

  it("strictly enforces cached rate limit boundary of exactly 60 requests per minute", () => {
    const store = new Map<string, number[]>();
    const key = "192.168.1.1";
    const limit = 60;
    const windowMs = 60_000;

    for (let i = 1; i <= limit; i++) {
      const res = checkInMemoryRateLimit(key, limit, windowMs, store);
      expect(res.success).toBe(true);
      expect(res.remaining).toBe(limit - i);
    }

    // 61st request must fail
    const blocked = checkInMemoryRateLimit(key, limit, windowMs, store);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("strictly enforces uncached rate limit boundary of exactly 5 requests per minute", () => {
    const store = new Map<string, number[]>();
    const key = "192.168.1.2";
    const limit = 5;
    const windowMs = 60_000;

    for (let i = 1; i <= limit; i++) {
      const res = checkInMemoryRateLimit(key, limit, windowMs, store);
      expect(res.success).toBe(true);
      expect(res.remaining).toBe(limit - i);
    }

    // 6th request must fail
    const blocked = checkInMemoryRateLimit(key, limit, windowMs, store);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("checkIdentifierRateLimit enforces authenticated user limit via in-memory fallback", async () => {
    const { checkIdentifierRateLimit } = await import("../lib/ratelimit");
    const userId = "test-user-b4-limits";
    const limit = 3;

    for (let i = 1; i <= limit; i++) {
      const res = await checkIdentifierRateLimit(userId, limit, 60);
      expect(res.success).toBe(true);
      expect(res.remaining).toBe(limit - i);
    }

    const blocked = await checkIdentifierRateLimit(userId, limit, 60);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  describe("sweepExpiredInMemoryKeys (Memory Boundedness)", () => {
    it("deletes entries that have zero active timestamps in the window", () => {
      const store = new Map<string, number[]>();
      const now = 100_000;
      const windowMs = 60_000;

      // Expired: older than 60s
      store.set("ip-old-1", [now - 70_000]);
      store.set("ip-old-2", [now - 65_000, now - 61_000]);
      // Active: within 60s
      store.set("ip-active", [now - 30_000, now - 10_000]);

      sweepExpiredInMemoryKeys(store, windowMs, now);

      expect(store.has("ip-old-1")).toBe(false);
      expect(store.has("ip-old-2")).toBe(false);
      expect(store.has("ip-active")).toBe(true);
      expect(store.get("ip-active")).toEqual([now - 30_000, now - 10_000]);
    });

    it("triggers automatic sweep when store size exceeds 1000 items in checkInMemoryRateLimit", () => {
      const store = new Map<string, number[]>();
      const now = Date.now();
      const windowMs = 60_000;

      // Populate 1005 keys that are already expired (older than 60s)
      for (let i = 0; i < 1005; i++) {
        store.set(`expired-key-${i}`, [now - 120_000]);
      }
      expect(store.size).toBe(1005);

      // Calling checkInMemoryRateLimit should trigger sweep because size > 1000
      const res = checkInMemoryRateLimit("fresh-key", 10, windowMs, store);
      expect(res.success).toBe(true);
      // All 1005 expired keys should have been evicted, leaving only "fresh-key"
      expect(store.size).toBe(1);
      expect(store.has("fresh-key")).toBe(true);
    });
  });
});
