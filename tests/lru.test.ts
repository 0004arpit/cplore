import { describe, it, expect } from "vitest";
import { ServerLRUCache } from "../lib/analyzer/lru";
import { AnalyzerResponse } from "../lib/providers/codeforces/classify";

describe("Server LRU Cache (A3 & )", () => {
  const dummyResponse: AnalyzerResponse = {
    handle: "tourist",
    display: "tourist",
    ageMinutes: 0,
    profile: { rating: 3800, maxRating: 3900, rank: "legendary grandmaster" },
    contests: [],
  };

  it("generates correct lowercased keys", () => {
    const lru = new ServerLRUCache(20);
    const key = lru.makeKey("Tourist", "2026-03-15T00:00:00.000Z", "ver-123");
    expect(key).toBe("tourist:2026-03-15T00:00:00.000Z:ver-123");
  });

  it("stores and retrieves memoized response on cache hit", () => {
    const lru = new ServerLRUCache(20);
    const now = 1000000;
    const key = lru.makeKey("tourist", now, "v1");

    lru.set(key, dummyResponse, now);
    const retrieved = lru.get(key, now + 60_000); // 1 minute later

    expect(retrieved).not.toBeNull();
    expect(retrieved?.handle).toBe("tourist");
    expect(retrieved?.ageMinutes).toBe(1);
  });

  it("strictly evicts and returns null for aged row (now - fetchedAt >= 10 min)", () => {
    const lru = new ServerLRUCache(20);
    const fetchedAt = 1000000;
    const key = lru.makeKey("tourist", fetchedAt, "v1");

    lru.set(key, dummyResponse, fetchedAt);

    // At 9 minutes 59 seconds -> fresh hit
    const fresh = lru.get(key, fetchedAt + 9 * 60 * 1000 + 59_000);
    expect(fresh).not.toBeNull();
    expect(fresh?.ageMinutes).toBe(9);

    // At exactly 10 minutes (600,000 ms) -> aged! Must return null
    const aged = lru.get(key, fetchedAt + 10 * 60 * 1000);
    expect(aged).toBeNull();

    // Verify it was evicted from cache
    expect(lru.size()).toBe(0);
  });

  it("evicts oldest entry when capacity (maxEntries = 20) is exceeded", () => {
    const lru = new ServerLRUCache(3); // Small size for testing
    const now = Date.now();

    const k1 = lru.makeKey("user1", now, "v1");
    const k2 = lru.makeKey("user2", now, "v1");
    const k3 = lru.makeKey("user3", now, "v1");
    const k4 = lru.makeKey("user4", now, "v1");

    lru.set(k1, dummyResponse, now);
    lru.set(k2, dummyResponse, now);
    lru.set(k3, dummyResponse, now);
    expect(lru.size()).toBe(3);

    // Access k1 so k2 becomes the oldest
    lru.get(k1, now);

    // Add k4 -> should evict k2 (oldest unaccessed)
    lru.set(k4, dummyResponse, now);
    expect(lru.size()).toBe(3);

    expect(lru.get(k1, now)).not.toBeNull();
    expect(lru.get(k2, now)).toBeNull(); // Evicted
    expect(lru.get(k3, now)).not.toBeNull();
    expect(lru.get(k4, now)).not.toBeNull();
  });
});
