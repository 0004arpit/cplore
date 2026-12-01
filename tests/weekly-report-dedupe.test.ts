import { describe, it, expect } from "vitest";
import { mergeSolvedItems, buildWeeklyReport } from "../lib/social/weekly-report";

describe("weekly report counts each solved problem once", () => {
  it("merges a daily-set solve with its user_problem_stats row (canonical id)", () => {
    const merged = mergeSolvedItems(
      [{ problem_id: "cf:1900:B", canonical_id: "cf:1899:D", solved_at: "2026-11-29T10:00:00+00:00" }],
      [{ problem_id: "cf:1899:D", first_ac_at: "2026-11-29T10:00:00+00:00" }]
    );
    expect(merged).toEqual([{ problem_id: "cf:1900:B", solved_at: "2026-11-29T10:00:00+00:00" }]);
  });

  it("keeps the earliest solve time across sources", () => {
    const merged = mergeSolvedItems(
      [{ problem_id: "cf:5:A", canonical_id: "cf:5:A", solved_at: "2026-11-29T10:00:00Z" }],
      [{ problem_id: "cf:5:A", first_ac_at: "2026-11-28T09:00:00Z" }]
    );
    expect(merged).toEqual([{ problem_id: "cf:5:A", solved_at: "2026-11-28T09:00:00Z" }]);
  });

  it("ignores unsolved items and keeps distinct problems", () => {
    const merged = mergeSolvedItems(
      [
        { problem_id: "cf:1:A", canonical_id: "cf:1:A", solved_at: null },
        { problem_id: "cf:2:A", canonical_id: "cf:2:A", solved_at: "2026-11-29T00:00:00Z" },
      ],
      [{ problem_id: "cf:3:A", first_ac_at: "2026-11-29T00:00:00Z" }, { problem_id: "cf:4:A", first_ac_at: null }]
    );
    expect(merged.map((m) => m.problem_id).sort()).toEqual(["cf:2:A", "cf:3:A"]);
  });

  it("weeklySolves no longer double counts", () => {
    const items = mergeSolvedItems(
      [{ problem_id: "cf:7:C", canonical_id: "cf:7:C", solved_at: "2026-11-30T05:00:00Z" }],
      [{ problem_id: "cf:7:C", first_ac_at: "2026-11-30T05:00:00Z" }]
    );
    const report = buildWeeklyReport([], items, new Date("2026-11-30T12:00:00Z"), "UTC");
    expect(report.weeklySolves).toBe(1);
  });
});
