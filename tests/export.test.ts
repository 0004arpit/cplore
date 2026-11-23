import { describe, it, expect } from "vitest";
import {
  sanitizeForCsvFormulaInjection,
  escapeCsvField,
  serializeProblemsToCsv,
  serializeProblemsToJson,
  CSV_HEADERS,
} from "../lib/analyzer/export";
import { ProblemWithContestContext } from "../lib/analyzer/sort";

function makeProblem(overrides: Partial<ProblemWithContestContext> = {}): ProblemWithContestContext {
  return {
    id: "cf:1900:A",
    canonical: "cf:1900:A",
    index: "A",
    group: "A",
    name: "Watermelon",
    rating: 800,
    tags: ["math", "brute force"],
    solvedBy: 50000,
    status: "solved_in_contest",
    mode: "C",
    solvedAtSec: 320,
    attempts: 1,
    failed: 0,
    fails: {},
    url: "https://codeforces.com/contest/1900/problem/A",
    contestStart: "2024-01-01T14:35:00.000Z",
    contestDivision: "Div. 2",
    contestRatingChange: 45,
    ...overrides,
  };
}

describe("CSV / JSON Export Logic", () => {
  describe("sanitizeForCsvFormulaInjection", () => {
    it("prefixes dangerous formula trigger characters with a single quote", () => {
      expect(sanitizeForCsvFormulaInjection("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
      expect(sanitizeForCsvFormulaInjection("+1+2")).toBe("'+1+2");
      expect(sanitizeForCsvFormulaInjection("-1-2")).toBe("'-1-2");
      expect(sanitizeForCsvFormulaInjection("@cmd|' /C calc'!A0")).toBe("'@cmd|' /C calc'!A0");
      expect(sanitizeForCsvFormulaInjection("\tTAB_INJECTION")).toBe("'\tTAB_INJECTION");
      expect(sanitizeForCsvFormulaInjection("\rCR_INJECTION")).toBe("'\rCR_INJECTION");
    });

    it("leaves safe strings untouched", () => {
      expect(sanitizeForCsvFormulaInjection("Normal Problem Name")).toBe("Normal Problem Name");
      expect(sanitizeForCsvFormulaInjection("12345")).toBe("12345");
      expect(sanitizeForCsvFormulaInjection("")).toBe("");
    });
  });

  describe("escapeCsvField", () => {
    it("handles null and undefined as empty string", () => {
      expect(escapeCsvField(null)).toBe("");
      expect(escapeCsvField(undefined)).toBe("");
    });

    it("escapes fields with commas, quotes, and newlines per RFC 4180", () => {
      expect(escapeCsvField("Hello, World")).toBe('"Hello, World"');
      expect(escapeCsvField('Problem "Special"')).toBe('"Problem ""Special"""');
      expect(escapeCsvField("Line1\nLine2")).toBe('"Line1\nLine2"');
    });

    it("protects against formula injection and escapes quotes if needed", () => {
      expect(escapeCsvField("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
      expect(escapeCsvField("=cmd,run")).toBe("\"'=cmd,run\"");
    });
  });

  describe("serializeProblemsToCsv", () => {
    it("serializes header line even with empty problems array", () => {
      const csv = serializeProblemsToCsv([]);
      const lines = csv.split("\r\n");
      expect(lines).toHaveLength(1);
      expect(lines[0]).toBe(CSV_HEADERS.join(","));
    });

    it("correctly serializes problem rows with null-safety and formula protection", () => {
      const problems: ProblemWithContestContext[] = [
        makeProblem({
          id: "cf:1900:A",
          name: "Watermelon",
          tags: ["math", "brute force"],
          rating: 800,
          contestRatingChange: 45,
        }),
        makeProblem({
          id: "cf:1900:B",
          name: "=DANGEROUS_FORMULA()",
          tags: ["Apples, Oranges"],
          rating: null,
          contestRatingChange: null,
          status: "attempted",
          failed: 3,
          attempts: 3,
        }),
      ];

      const csv = serializeProblemsToCsv(problems);
      const lines = csv.split("\r\n");
      expect(lines).toHaveLength(3);

      // Check row 1
      expect(lines[1]).toContain("cf:1900:A");
      expect(lines[1]).toContain("Watermelon");
      expect(lines[1]).toContain("math; brute force");
      expect(lines[1]).toContain("800");
      expect(lines[1]).toContain("45");

      // Check row 2 (formula injection sanitized)
      expect(lines[2]).toContain("cf:1900:B");
      expect(lines[2]).toContain("Apples, Oranges");
      expect(lines[2]).toContain("'=DANGEROUS_FORMULA()");
      expect(lines[2]).toContain("attempted");
    });
  });

  describe("serializeProblemsToJson", () => {
    it("serializes structured JSON with metadata and problem array", () => {
      const problems: ProblemWithContestContext[] = [
        makeProblem({
          id: "cf:1900:A",
          name: "Watermelon",
          tags: ["math"],
        }),
      ];

      const meta = {
        handle: "tourist",
        exportedAt: "2026-11-23T12:00:00Z",
        totalCount: 1,
        filters: { division: ["Div. 2"] },
      };

      const jsonStr = serializeProblemsToJson(problems, meta);
      const parsed = JSON.parse(jsonStr);

      expect(parsed.meta.handle).toBe("tourist");
      expect(parsed.meta.totalCount).toBe(1);
      expect(parsed.meta.filters.division).toEqual(["Div. 2"]);
      expect(parsed.problems).toHaveLength(1);
      expect(parsed.problems[0].id).toBe("cf:1900:A");
      expect(parsed.problems[0].name).toBe("Watermelon");
      expect(parsed.problems[0].tags).toEqual(["math"]);
      expect(parsed.problems[0].rating).toBe(800);
    });
  });
});
