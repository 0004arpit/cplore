import { describe, it, expect } from "vitest";
import { calculateStreak, SheetDailySetState, getPreviousDateStr } from "../lib/sheets/streak";

describe("Streak Engine Pure Logic", () => {
  it("getPreviousDateStr calculates yesterday's date accurately across month/year boundaries", () => {
    expect(getPreviousDateStr("2026-11-24")).toBe("2026-11-23");
    expect(getPreviousDateStr("2026-03-01")).toBe("2026-02-28");
    expect(getPreviousDateStr("2026-01-01")).toBe("2025-12-31");
  });

  it("returns zero streak when no sets exist", () => {
    const res = calculateStreak([], "2026-11-24");
    expect(res.currentStreak).toBe(0);
    expect(res.longestStreak).toBe(0);
    expect(res.totalCompleteDays).toBe(0);
    expect(res.isTodayComplete).toBe(false);
    expect(res.streakActive).toBe(false);
  });

  it("day is complete iff all items have solved_at", () => {
    const sets: SheetDailySetState[] = [
      {
        set_date: "2026-11-24",
        items: [
          { position: 1, problem_id: "1A", canonical_id: "1A", solved_at: "2026-11-24T10:00:00Z" },
          { position: 2, problem_id: "1B", canonical_id: "1B", solved_at: "2026-11-24T11:00:00Z" },
        ],
      },
    ];

    const res = calculateStreak(sets, "2026-11-24");
    expect(res.isTodayComplete).toBe(true);
    expect(res.currentStreak).toBe(1);
    expect(res.longestStreak).toBe(1);
    expect(res.totalCompleteDays).toBe(1);
    expect(res.totalProblemsSolved).toBe(2);
  });

  it("unfinished today does NOT break the streak from yesterday", () => {
    const sets: SheetDailySetState[] = [
      {
        set_date: "2026-11-23", // Complete yesterday
        items: [
          { position: 1, problem_id: "1A", canonical_id: "1A", solved_at: "2026-11-23T10:00:00Z" },
        ],
      },
      {
        set_date: "2026-11-24", // Unfinished today
        items: [
          { position: 1, problem_id: "1B", canonical_id: "1B", solved_at: null },
        ],
      },
    ];

    const res = calculateStreak(sets, "2026-11-24");
    expect(res.isTodayComplete).toBe(false);
    expect(res.currentStreak).toBe(1); // Still active from yesterday
    expect(res.longestStreak).toBe(1);
    expect(res.totalCompleteDays).toBe(1);
    expect(res.streakActive).toBe(true);
  });

  it("multi-day streak accumulates consecutively", () => {
    const sets: SheetDailySetState[] = [
      {
        set_date: "2026-11-21",
        items: [{ position: 1, problem_id: "1A", canonical_id: "1A", solved_at: "2026-11-21T10:00:00Z" }],
      },
      {
        set_date: "2026-11-22",
        items: [{ position: 1, problem_id: "1B", canonical_id: "1B", solved_at: "2026-11-22T10:00:00Z" }],
      },
      {
        set_date: "2026-11-23",
        items: [{ position: 1, problem_id: "1C", canonical_id: "1C", solved_at: "2026-11-23T10:00:00Z" }],
      },
      {
        set_date: "2026-11-24",
        items: [{ position: 1, problem_id: "1D", canonical_id: "1D", solved_at: "2026-11-24T10:00:00Z" }],
      },
    ];

    const res = calculateStreak(sets, "2026-11-24");
    expect(res.currentStreak).toBe(4);
    expect(res.longestStreak).toBe(4);
    expect(res.totalCompleteDays).toBe(4);
    expect(res.isTodayComplete).toBe(true);
  });

  it("missed day in the past breaks streak", () => {
    const sets: SheetDailySetState[] = [
      {
        set_date: "2026-11-20",
        items: [{ position: 1, problem_id: "1A", canonical_id: "1A", solved_at: "2026-11-20T10:00:00Z" }],
      },
      {
        set_date: "2026-11-21",
        items: [{ position: 1, problem_id: "1B", canonical_id: "1B", solved_at: "2026-11-21T10:00:00Z" }],
      },
      // 2026-11-22 missed!
      {
        set_date: "2026-11-23",
        items: [{ position: 1, problem_id: "1C", canonical_id: "1C", solved_at: "2026-11-23T10:00:00Z" }],
      },
      {
        set_date: "2026-11-24",
        items: [{ position: 1, problem_id: "1D", canonical_id: "1D", solved_at: "2026-11-24T10:00:00Z" }],
      },
    ];

    const res = calculateStreak(sets, "2026-11-24");
    expect(res.currentStreak).toBe(2); // Only 23 and 24
    expect(res.longestStreak).toBe(2);
    expect(res.totalCompleteDays).toBe(4);
  });
});
