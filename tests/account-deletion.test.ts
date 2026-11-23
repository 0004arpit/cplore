import { describe, it, expect } from "vitest";
import { validateDeletionConfirmation } from "../lib/account/deletion";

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
