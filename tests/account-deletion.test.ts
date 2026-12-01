import { describe, it, expect } from "vitest";
import { validateDeletionConfirmation } from "../lib/account/deletion";
import { checkIdentifierRateLimit } from "../lib/ratelimit";

describe("validateDeletionConfirmation", () => {
  it("accepts linked handle case-insensitively when user has linked handle", () => {
    expect(validateDeletionConfirmation("tourist", "tourist")).toBe(true);
    expect(validateDeletionConfirmation("TOURIST", "tourist")).toBe(true);
    expect(validateDeletionConfirmation("  tourist  ", "tourist")).toBe(true);
  });

  it("rejects mismatched handle when user has linked handle", () => {
    expect(validateDeletionConfirmation("maspy", "tourist")).toBe(false);
    expect(validateDeletionConfirmation("DELETE", "tourist")).toBe(false);
  });

  it("accepts literal DELETE when user has no linked handle", () => {
    expect(validateDeletionConfirmation("DELETE", null)).toBe(true);
    expect(validateDeletionConfirmation("DELETE", "")).toBe(true);
    expect(validateDeletionConfirmation("DELETE", undefined)).toBe(true);
  });

  it("rejects non-DELETE inputs when user has no linked handle", () => {
    expect(validateDeletionConfirmation("delete", null)).toBe(false); // must be uppercase DELETE
    expect(validateDeletionConfirmation("confirm", null)).toBe(false);
    expect(validateDeletionConfirmation("", null)).toBe(false);
    expect(validateDeletionConfirmation(null, null)).toBe(false);
  });
});

describe("Account Deletion Rate Limit", () => {
  it("enforces 3 deletion attempts per hour per user key", async () => {
    const userId = "del-test-user-sec10";
    const key = `user:${userId}:account:delete`;

    const r1 = await checkIdentifierRateLimit(key, 3, 3600);
    expect(r1.success).toBe(true);
    expect(r1.remaining).toBe(2);

    const r2 = await checkIdentifierRateLimit(key, 3, 3600);
    expect(r2.success).toBe(true);
    expect(r2.remaining).toBe(1);

    const r3 = await checkIdentifierRateLimit(key, 3, 3600);
    expect(r3.success).toBe(true);
    expect(r3.remaining).toBe(0);

    const r4 = await checkIdentifierRateLimit(key, 3, 3600);
    expect(r4.success).toBe(false);
    expect(r4.remaining).toBe(0);
    expect(r4.reset).toBeGreaterThan(0);
  });

  it("enforces 5 export attempts per minute per user key", async () => {
    const userId = "export-test-user-mf3";
    const key = `user:${userId}:export`;

    for (let i = 1; i <= 5; i++) {
      const r = await checkIdentifierRateLimit(key, 5, 60);
      expect(r.success).toBe(true);
      expect(r.remaining).toBe(5 - i);
    }

    const blocked = await checkIdentifierRateLimit(key, 5, 60);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.reset).toBeGreaterThan(0);
  });
});
