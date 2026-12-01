import { describe, it, expect } from "vitest";
import { problemNoteSchema } from "../lib/account/schemas";

describe("problemNoteSchema problem_id bounds", () => {
  it("accepts real canonical ids", () => {
    for (const id of ["cf:1900:A", "cf:1850:C1", "cf:2040:F2", "cf:1:A"]) {
      expect(problemNoteSchema.safeParse({ problem_id: id }).success).toBe(true);
    }
  });

  it("rejects oversized and malformed ids", () => {
    for (const id of ["x".repeat(100_000), "cf:1900:" + "A".repeat(60), "cf:1900", "1900A", "cf:19 00:A", "cf:1900:A;drop"]) {
      expect(problemNoteSchema.safeParse({ problem_id: id }).success).toBe(false);
    }
  });
});
