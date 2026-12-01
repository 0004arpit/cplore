import { describe, it, expect } from "vitest";
import { verifyBearer } from "../lib/security";

describe("verifyBearer pure logic", () => {
  const secret = "cplore-test-secret-value-123456789";

  it("returns true for matching bearer token", () => {
    expect(verifyBearer(`Bearer ${secret}`, secret)).toBe(true);
  });

  it("returns false for wrong token of same length", () => {
    expect(verifyBearer("Bearer cplore-wrong-secret-value-123456789", secret)).toBe(false);
  });

  it("returns false for token of different length", () => {
    expect(verifyBearer("Bearer short-token", secret)).toBe(false);
  });

  it("returns false for missing Bearer prefix", () => {
    expect(verifyBearer(secret, secret)).toBe(false);
  });

  it("returns false for null, undefined, or empty inputs", () => {
    expect(verifyBearer(null, secret)).toBe(false);
    expect(verifyBearer(undefined, secret)).toBe(false);
    expect(verifyBearer("", secret)).toBe(false);
    expect(verifyBearer(`Bearer ${secret}`, "")).toBe(false);
  });
});


import { rateLimitResponse, retryAfterSeconds } from "../lib/security";

describe("Retry-After is never negative", () => {
  it("passes positive seconds through (rounded up)", () => {
    expect(retryAfterSeconds(42)).toBe(42);
    expect(retryAfterSeconds(0.2)).toBe(1);
  });

  it("clamps negative, zero and NaN to 1 (the old social-route bug sent -1796028364)", () => {
    expect(retryAfterSeconds(-1796028364)).toBe(1);
    expect(retryAfterSeconds(0)).toBe(1);
    expect(retryAfterSeconds(Number.NaN)).toBe(1);
  });

  it("omits the header only when no reset is given", async () => {
    expect(rateLimitResponse().headers.get("Retry-After")).toBeNull();
    const res = rateLimitResponse(-5);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("1");
  });
});
