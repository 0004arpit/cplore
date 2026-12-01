import { describe, it, expect } from "vitest";
import { isFreshFetchedAt, FRESH_WINDOW_MS } from "../lib/analyzer/freshness";

describe("isFreshFetchedAt (never serve stale cache as current)", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z");

  it("is fresh just under 10 minutes old", () => {
    expect(isFreshFetchedAt(new Date(now - FRESH_WINDOW_MS + 1).toISOString(), now)).toBe(true);
  });

  it("is stale at exactly 10 minutes and beyond (e.g. a 13-day-old row)", () => {
    expect(isFreshFetchedAt(new Date(now - FRESH_WINDOW_MS).toISOString(), now)).toBe(false);
    expect(isFreshFetchedAt("2026-11-17T12:00:00+00:00", now)).toBe(false);
  });

  it("treats missing, invalid or future timestamps as not fresh", () => {
    expect(isFreshFetchedAt(null, now)).toBe(false);
    expect(isFreshFetchedAt(undefined, now)).toBe(false);
    expect(isFreshFetchedAt("not-a-date", now)).toBe(false);
    expect(isFreshFetchedAt(new Date(now + 60_000).toISOString(), now)).toBe(false);
  });
});
