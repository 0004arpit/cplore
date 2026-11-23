import { describe, it, expect } from "vitest";
import { parseHandle } from "../lib/providers/codeforces/handle";

describe("parseHandle pure validator", () => {
  it("accepts valid Codeforces handles", () => {
    const validHandles = [
      "tourist",
      "Petr",
      "Benq",
      "ecnerwala",
      "user_123",
      "abc-def",
      "john.doe",
      "___",
      "12345",
      "A".repeat(24),
    ];

    for (const h of validHandles) {
      const res = parseHandle(h);
      expect(res.valid).toBe(true);
      expect(res.normalized).toBe(h.toLowerCase());
    }
  });

  it("trims whitespace", () => {
    const res = parseHandle("  tourist  ");
    expect(res.valid).toBe(true);
    expect(res.raw).toBe("tourist");
    expect(res.normalized).toBe("tourist");
  });

  it("rejects handles shorter than 3 characters", () => {
    expect(parseHandle("ab").valid).toBe(false);
    expect(parseHandle("a").valid).toBe(false);
  });

  it("rejects handles longer than 24 characters", () => {
    expect(parseHandle("A".repeat(25)).valid).toBe(false);
  });

  it("rejects handles with invalid characters", () => {
    expect(parseHandle("tourist!").valid).toBe(false);
    expect(parseHandle("user@codeforces").valid).toBe(false);
    expect(parseHandle("john doe").valid).toBe(false);
    expect(parseHandle("hello/world").valid).toBe(false);
  });

  it("rejects null, undefined, and empty inputs", () => {
    expect(parseHandle(null).valid).toBe(false);
    expect(parseHandle(undefined).valid).toBe(false);
    expect(parseHandle("").valid).toBe(false);
    expect(parseHandle("   ").valid).toBe(false);
  });
});

