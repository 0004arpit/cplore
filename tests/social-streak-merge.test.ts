import { describe, it, expect } from "vitest";
import { calculateStreak, SheetDailySetState } from "../lib/sheets/streak";
import { buildWeeklyReport } from "../lib/social/weekly-report";
import { computeUserStreaks } from "../lib/social/leaderboard";

const item = (solved: boolean) => ({ position: 0, problem_id: "p", canonical_id: "p", solved_at: solved ? "2026-11-30T01:00:00Z" : null });
const set = (date: string, ...solved: boolean[]): SheetDailySetState => ({ set_date: date, items: solved.map(item) });

describe("sets from several sheets on the same date merge with OR", () => {
  // Sheet A complete today, sheet B unfinished today; yesterday complete on one sheet.
  const a = [set("2026-11-29", true), set("2026-11-30", true, true)];
  const b = [set("2026-11-30", true, false)];

  it("the result no longer depends on row order", () => {
    const one = calculateStreak([...a, ...b], "2026-11-30");
    const two = calculateStreak([...b, ...a], "2026-11-30");
    expect(one).toEqual(two);
    expect(one.isTodayComplete).toBe(true);
    expect(one.currentStreak).toBe(2);
    expect(one.totalProblemsSolved).toBe(4);
  });

  it("a date is incomplete only when no set for it is complete", () => {
    const s = calculateStreak([set("2026-11-30", false), set("2026-11-30", true, false)], "2026-11-30");
    expect(s.isTodayComplete).toBe(false);
  });

  it("per-sheet streaks (one set per date) are unchanged", () => {
    const s = calculateStreak([set("2026-11-28", true), set("2026-11-29", true), set("2026-11-30", false)], "2026-11-30");
    expect(s.currentStreak).toBe(2);
    expect(s.longestStreak).toBe(2);
  });

  it("the weekly report's complete-day count uses the same OR rule", () => {
    const r1 = buildWeeklyReport([...a, ...b], [], new Date("2026-11-30T12:00:00Z"), "UTC");
    const r2 = buildWeeklyReport([...b, ...a], [], new Date("2026-11-30T12:00:00Z"), "UTC");
    expect(r1.completeDays).toBe(2);
    expect(r2.completeDays).toBe(2);
  });
});

describe("leaderboard 'today' is each user's own local date", () => {
  it("a user east of UTC whose local day has started gets their new day", () => {
    // 2026-11-30T20:00Z = 2026-12-01 01:30 in Asia/Kolkata; set for 12-01 complete.
    const now = new Date("2026-11-30T20:00:00Z");
    const sets = new Map([["india", [set("2026-11-30", true), set("2026-12-01", true)]]]);
    const kolkata = computeUserStreaks(["india"], sets, new Map([["india", "Asia/Kolkata"]]), now);
    expect(kolkata.get("india")).toEqual({ current: 2, longest: 2 });

    // The old behaviour (UTC for everyone) would stop at 11-30.
    const utc = computeUserStreaks(["india"], sets, new Map(), now);
    expect(utc.get("india")?.current).toBe(1);
  });

  it("falls back to UTC when a user has no timezone", () => {
    const out = computeUserStreaks(["x"], new Map(), new Map(), new Date());
    expect(out.get("x")).toEqual({ current: 0, longest: 0 });
  });
});
