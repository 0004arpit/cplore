import { describe, it, expect, vi } from "vitest";
import {
  getPrefix,
  getRateLimitKey,
  getThrottleKey,
  calculateWindowReset,
  retryAcquireLock,
  checkInMemoryRateLimit,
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

  it("strictly enforces cached rate limit boundary of exactly 60 requests per minute (A2)", () => {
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

  it("strictly enforces uncached rate limit boundary of exactly 5 requests per minute (A2)", () => {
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
});
