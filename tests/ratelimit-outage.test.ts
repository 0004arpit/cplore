import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";

// Simulate an Upstash outage: every network call rejects.
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async set(): Promise<string> {
      throw new Error("fetch failed");
    }
  },
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow() {
      return {};
    }
    async limit(): Promise<never> {
      throw new Error("fetch failed");
    }
  },
}));

import { checkRateLimit, checkIdentifierRateLimit, acquireGlobalThrottle } from "../lib/ratelimit";

describe("Upstash failures fall back to in-memory limiting instead of throwing", () => {
  const saved = { ...process.env };

  beforeAll(() => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.invalid";
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token-not-a-secret";
    delete process.env.VERCEL_ENV;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterAll(() => {
    process.env = saved;
    vi.restoreAllMocks();
  });

  it("checkRateLimit keeps enforcing the uncached 5/min limit during an outage", async () => {
    const ip = "203.0.113.50";
    for (let i = 0; i < 5; i++) {
      expect((await checkRateLimit(ip, false)).success).toBe(true);
    }
    expect((await checkRateLimit(ip, false)).success).toBe(false);
  });

  it("checkIdentifierRateLimit keeps enforcing its limit during an outage", async () => {
    const id = "user:outage-test:account:delete";
    for (let i = 0; i < 3; i++) {
      expect((await checkIdentifierRateLimit(id, 3, 3600)).success).toBe(true);
    }
    const blocked = await checkIdentifierRateLimit(id, 3, 3600);
    expect(blocked.success).toBe(false);
    expect(blocked.reset).toBeGreaterThan(60); // 1-hour window, not a 60s one
  });

  it("acquireGlobalThrottle resolves via the in-memory mutex instead of rejecting", async () => {
    await expect(acquireGlobalThrottle()).resolves.toBe(true);
  });
});
