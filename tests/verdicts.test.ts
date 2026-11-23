import { describe, it, expect } from "vitest";
import { countsAsFailure } from "../lib/providers/codeforces/verdicts";

describe("countsAsFailure pure logic", () => {
  it("returns true for all verdicts in YES list", () => {
    const failures = [
      "WRONG_ANSWER",
      "COMPILATION_ERROR",
      "RUNTIME_ERROR",
      "TIME_LIMIT_EXCEEDED",
      "MEMORY_LIMIT_EXCEEDED",
      "IDLENESS_LIMIT_EXCEEDED",
      "PRESENTATION_ERROR",
      "SECURITY_VIOLATED",
      "CHALLENGED",
      "PARTIAL",
    ];

    for (const f of failures) {
      expect(countsAsFailure(f)).toBe(true);
    }
  });

  it("returns false for verdicts in NO list (judge-side, unjudged, or accepted)", () => {
    const nonFailures = [
      "OK",
      "SKIPPED",
      "TESTING",
      "REJECTED",
      "FAILED",
      "CRASHED",
      "INPUT_PREPARATION_CRASHED",
    ];

    for (const nf of nonFailures) {
      expect(countsAsFailure(nf)).toBe(false);
    }
  });

  it("returns false for null, undefined, or empty verdicts", () => {
    expect(countsAsFailure(null)).toBe(false);
    expect(countsAsFailure(undefined)).toBe(false);
    expect(countsAsFailure("")).toBe(false);
  });
});

