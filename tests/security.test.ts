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

