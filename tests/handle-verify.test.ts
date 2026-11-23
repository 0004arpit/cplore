import { describe, it, expect } from "vitest";
import {
  generateChallengeCode,
  matchesChallengeCode,
  evaluateVerificationAttempt,
  computeNextFailureState,
} from "../lib/auth/handle-verify";

describe("generateChallengeCode", () => {
  it("generates a code starting with cplore- and 6 alphanumeric chars", () => {
    const code = generateChallengeCode();
    expect(code).toMatch(/^cplore-[2-9A-Z]{6}$/);
  });

  it("produces distinct codes across multiple invocations", () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateChallengeCode()));
    expect(codes.size).toBe(50);
  });
});

describe("matchesChallengeCode", () => {
  const code = "cplore-8F3KQ2";

  it("matches substring in firstName", () => {
    expect(
      matchesChallengeCode(
        { firstName: "Hello cplore-8F3KQ2 World", lastName: "", organization: "" },
        code
      )
    ).toBe(true);
  });

  it("matches substring in lastName", () => {
    expect(
      matchesChallengeCode(
        { firstName: "Arpit", lastName: "cplore-8F3KQ2", organization: "" },
        code
      )
    ).toBe(true);
  });

  it("matches substring in organization", () => {
    expect(
      matchesChallengeCode(
        { firstName: "John", lastName: "Doe", organization: "IIT [cplore-8F3KQ2]" },
        code
      )
    ).toBe(true);
  });

  it("matches case-insensitively", () => {
    expect(
      matchesChallengeCode(
        { firstName: "CPLORE-8F3KQ2", lastName: "", organization: "" },
        "cplore-8f3kq2"
      )
    ).toBe(true);
  });

  it("returns false when code is not in any field", () => {
    expect(
      matchesChallengeCode(
        { firstName: "Arpit", lastName: "Sharma", organization: "University" },
        code
      )
    ).toBe(false);
  });

  it("returns false for null, undefined, or empty profile", () => {
    expect(matchesChallengeCode(null, code)).toBe(false);
    expect(matchesChallengeCode(undefined, code)).toBe(false);
    expect(matchesChallengeCode({}, code)).toBe(false);
    expect(
      matchesChallengeCode({ firstName: "test" }, "")
    ).toBe(false);
  });
});

describe("evaluateVerificationAttempt", () => {
  const now = 1700000000000;

  it("allows active, unexpired, unblocked challenge", () => {
    const challenge = {
      expires_at: new Date(now + 5 * 60 * 1000).toISOString(),
      attempts: 2,
      blocked_until: null,
    };
    const res = evaluateVerificationAttempt(challenge, now);
    expect(res.allowed).toBe(true);
  });

  it("rejects challenge when blocked_until is in the future", () => {
    const challenge = {
      expires_at: new Date(now + 5 * 60 * 1000).toISOString(),
      attempts: 5,
      blocked_until: new Date(now + 10 * 60 * 1000).toISOString(),
    };
    const res = evaluateVerificationAttempt(challenge, now);
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe("blocked");
    expect(res.blockedUntil).toBe(challenge.blocked_until);
  });

  it("allows challenge when blocked_until has expired", () => {
    const challenge = {
      expires_at: new Date(now + 5 * 60 * 1000).toISOString(),
      attempts: 5,
      blocked_until: new Date(now - 1000).toISOString(), // Block is in the past
    };
    const res = evaluateVerificationAttempt(challenge, now);
    expect(res.allowed).toBe(true);
  });

  it("rejects challenge when expires_at has passed", () => {
    const challenge = {
      expires_at: new Date(now - 1000).toISOString(), // Expired
      attempts: 0,
      blocked_until: null,
    };
    const res = evaluateVerificationAttempt(challenge, now);
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe("expired");
  });
});

describe("computeNextFailureState", () => {
  const now = 1700000000000;

  it("increments attempts without blocking for attempts 1 to 4", () => {
    expect(computeNextFailureState(0, now)).toEqual({
      attempts: 1,
      blockedUntil: null,
    });
    expect(computeNextFailureState(3, now)).toEqual({
      attempts: 4,
      blockedUntil: null,
    });
  });

  it("sets blocked_until to now + 15 minutes on the 5th attempt", () => {
    const res = computeNextFailureState(4, now);
    expect(res.attempts).toBe(5);
    expect(res.blockedUntil).toBe(new Date(now + 15 * 60 * 1000).toISOString());
  });

  it("keeps blocking on attempts above 5", () => {
    const res = computeNextFailureState(5, now);
    expect(res.attempts).toBe(6);
    expect(res.blockedUntil).toBe(new Date(now + 15 * 60 * 1000).toISOString());
  });
});
