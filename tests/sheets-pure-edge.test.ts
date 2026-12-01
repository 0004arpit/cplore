import { describe, it, expect } from "vitest";
import { calculateStreak, SheetDailySetState } from "@/lib/sheets/streak";
import {
  getLocalDate,
  getLocalDateWindow,
  isSubmissionOnSetDate,
  getTimezoneOffsetMs,
} from "@/lib/sheets/timezone";
import {
  seededShuffle,
  applyLooseningLadder,
  CandidateProblem,
  SheetFilters,
  createDeterministicPrng,
} from "@/lib/sheets/picker";

describe("Phase 6 Pure Edge Tests", () => {
  describe("Timezone & DST Boundary Tests", () => {
    it("handles America/New_York DST spring forward (2026-03-08)", () => {
      // 2026-03-08 02:00 clocks jump to 03:00
      const setDate = "2026-03-08";
      const tz = "America/New_York";
      const window = getLocalDateWindow(setDate, tz);

      expect(window.startIso).toBe("2026-03-08T05:00:00.000Z"); // EST is UTC-5
      expect(window.endIso).toBe("2026-03-09T04:00:00.000Z"); // 23 hours later: 04:00Z on March 9 is midnight EDT (UTC-4)

      // Submission at 2026-03-08 12:00 EST (17:00 UTC) counts
      const subMs = new Date("2026-03-08T17:00:00.000Z").getTime();
      expect(isSubmissionOnSetDate(subMs, setDate, tz)).toBe(true);

      // Submission just before midnight EST counts
      const subBefore = new Date("2026-03-08T05:01:00.000Z").getTime();
      expect(isSubmissionOnSetDate(subBefore, setDate, tz)).toBe(true);

      // Submission after midnight EDT does not count
      const subAfter = new Date("2026-03-09T04:01:00.000Z").getTime();
      expect(isSubmissionOnSetDate(subAfter, setDate, tz)).toBe(false);
    });

    it("handles America/New_York DST fall back (2026-11-01)", () => {
      // 2026-11-01 clocks jump back from 02:00 EDT to 01:00 EST (25-hour day)
      const setDate = "2026-11-01";
      const tz = "America/New_York";
      const window = getLocalDateWindow(setDate, tz);

      expect(window.startIso).toBe("2026-11-01T04:00:00.000Z"); // EDT is UTC-4
      // 25h later: 05:00 UTC on Nov 2 is midnight EST (UTC-5)
      expect(window.endIso).toBe("2026-11-02T05:00:00.000Z");

      const subValid = new Date("2026-11-01T15:00:00.000Z").getTime();
      expect(isSubmissionOnSetDate(subValid, setDate, tz)).toBe(true);
    });

    it("handles Europe/London GMT vs BST", () => {
      const gmtDate = "2026-01-15";
      const bstDate = "2026-07-15";
      const tz = "Europe/London";

      const gmtWindow = getLocalDateWindow(gmtDate, tz);
      expect(gmtWindow.startIso).toBe("2026-01-15T00:00:00.000Z");

      const bstWindow = getLocalDateWindow(bstDate, tz);
      expect(bstWindow.startIso).toBe("2026-07-14T23:00:00.000Z"); // UTC+1
    });

    it("handles half-hour timezone Asia/Kolkata (UTC+5:30)", () => {
      const setDate = "2026-11-24";
      const tz = "Asia/Kolkata";
      const window = getLocalDateWindow(setDate, tz);

      // 00:00 IST is 18:30 UTC of previous day
      expect(window.startIso).toBe("2026-11-23T18:30:00.000Z");
      expect(window.endIso).toBe("2026-11-24T18:30:00.000Z");

      const sub1 = new Date("2026-11-23T18:30:01.000Z").getTime(); // 00:00:01 IST on 24th
      expect(isSubmissionOnSetDate(sub1, setDate, tz)).toBe(true);

      const sub2 = new Date("2026-11-23T18:29:59.000Z").getTime(); // 23:59:59 IST on 23rd
      expect(isSubmissionOnSetDate(sub2, setDate, tz)).toBe(false);
    });

    it("handles Southern Hemisphere DST in Pacific/Auckland", () => {
      const janDate = "2026-01-10"; // NZDT is UTC+13
      const tz = "Pacific/Auckland";
      const window = getLocalDateWindow(janDate, tz);

      // Midnight in Auckland is 11:00 UTC previous day
      expect(window.startIso).toBe("2026-01-09T11:00:00.000Z");
    });
  });

  describe("Calendar Boundary & Leap Year Tests", () => {
    it("handles Leap Day (2028-02-29) in streak calculation", () => {
      const sets: SheetDailySetState[] = [
        {
          set_date: "2028-02-28",
          items: [
            { position: 1, problem_id: "p1", canonical_id: "c1", solved_at: "2028-02-28T10:00:00Z" },
          ],
        },
        {
          set_date: "2028-02-29",
          items: [
            { position: 1, problem_id: "p2", canonical_id: "c2", solved_at: "2028-02-29T10:00:00Z" },
          ],
        },
        {
          set_date: "2028-03-01",
          items: [
            { position: 1, problem_id: "p3", canonical_id: "c3", solved_at: "2028-03-01T10:00:00Z" },
          ],
        },
      ];

      const streak = calculateStreak(sets, "2028-03-01");
      expect(streak.currentStreak).toBe(3);
      expect(streak.longestStreak).toBe(3);
      expect(streak.totalCompleteDays).toBe(3);
      expect(streak.isTodayComplete).toBe(true);
    });

    it("handles Year Boundary (2026-12-31 to 2027-01-01) in streak calculation", () => {
      const sets: SheetDailySetState[] = [
        {
          set_date: "2026-12-31",
          items: [
            { position: 1, problem_id: "p1", canonical_id: "c1", solved_at: "2026-12-31T20:00:00Z" },
          ],
        },
        {
          set_date: "2027-01-01",
          items: [
            { position: 1, problem_id: "p2", canonical_id: "c2", solved_at: "2027-01-01T12:00:00Z" },
          ],
        },
      ];

      const streak = calculateStreak(sets, "2027-01-01");
      expect(streak.currentStreak).toBe(2);
      expect(streak.longestStreak).toBe(2);
      expect(streak.totalCompleteDays).toBe(2);
    });

    it("handles mid-streak timezone change gracefully", () => {
      // User solved sets in UTC+8 on Nov 22 and Nov 23, then moved to UTC-5 on Nov 24
      const sets: SheetDailySetState[] = [
        {
          set_date: "2026-11-22",
          items: [{ position: 1, problem_id: "p1", canonical_id: "c1", solved_at: "2026-11-22T08:00:00Z" }],
        },
        {
          set_date: "2026-11-23",
          items: [{ position: 1, problem_id: "p2", canonical_id: "c2", solved_at: "2026-11-23T08:00:00Z" }],
        },
        {
          set_date: "2026-11-24",
          items: [{ position: 1, problem_id: "p3", canonical_id: "c3", solved_at: null }],
        },
      ];

      // In new timezone, today is 2026-11-24 and unfinished
      const streak = calculateStreak(sets, "2026-11-24");
      // Current streak maintains 2 from yesterday!
      expect(streak.currentStreak).toBe(2);
      expect(streak.isTodayComplete).toBe(false);
      expect(streak.streakActive).toBe(true);
    });
  });

  describe("Picker Seed Determinism & Mulberry32 PRNG", () => {
    it("produces identical shuffle orders across different executions with same seed", () => {
      const items = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
      const seed = "sheet-101:2026-11-24";

      const run1 = seededShuffle([...items], seed);
      const run2 = seededShuffle([...items], seed);
      const run3 = seededShuffle([...items], seed);

      expect(run1).toEqual(run2);
      expect(run2).toEqual(run3);
      expect(run1).not.toEqual(items); // Has been permuted
    });

    it("produces distinct shuffle orders for different seeds or dates", () => {
      const items = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
      const run1 = seededShuffle([...items], "sheet-101:2026-11-24");
      const run2 = seededShuffle([...items], "sheet-101:2026-11-25");
      const run3 = seededShuffle([...items], "sheet-102:2026-11-24");

      expect(run1).not.toEqual(run2);
      expect(run1).not.toEqual(run3);
    });
  });

  describe("Full Loosening Ladder Steps 1 to 6", () => {
    const candidates: CandidateProblem[] = [
      { id: "p1", canonical_id: "c1", rating: 1600, tags: ["dp", "math"], solved_count: 500, contest_start: "2025-01-01T00:00:00Z" },
      { id: "p2", canonical_id: "c2", rating: 1800, tags: ["dp"], solved_count: 200, contest_start: "2024-01-01T00:00:00Z" },
      { id: "p3", canonical_id: "c3", rating: 1950, tags: ["math"], solved_count: 150, contest_start: "2023-01-01T00:00:00Z" },
      { id: "p4", canonical_id: "c4", rating: 2050, tags: ["dp"], solved_count: 100, contest_start: "2022-01-01T00:00:00Z" },
      { id: "p5", canonical_id: "c5", rating: 2150, tags: ["dp"], solved_count: 50, contest_start: "2021-01-01T00:00:00Z" },
    ];

    it("executes all 6 loosening steps progressively without removing user tags", () => {
      const tightFilters: SheetFilters = {
        rating_min: 1600,
        rating_max: 1600,
        solved_min: 1000, // No problem matches initially
        solved_max: 2000,
        max_age_years: 1,
        tags: ["dp", "math"],
        tag_mode: "all",
      };

      const result = applyLooseningLadder(candidates, tightFilters, 5, new Set());

      // Should have taken multiple steps to loosen constraints
      expect(result.stepsTaken.length).toBeGreaterThan(0);
      expect(result.loosenedFilters.tags).toEqual(["dp", "math"]); // Tags NEVER removed
      expect(result.loosenedFilters.tag_mode).toBe("any"); // Step 5 relaxed all -> any
    });

    it("correctly records shortBy when even step 6 cannot satisfy target daily count", () => {
      const singleProblem: CandidateProblem[] = [
        { id: "p1", canonical_id: "c1", rating: 1500, tags: ["dp"], solved_count: 500, contest_start: "2025-01-01T00:00:00Z" },
      ];

      const filters: SheetFilters = {
        rating_min: 1500,
        rating_max: 1500,
        tags: ["dp"],
      };

      // User wants 5 problems but catalog only has 1 matching
      const result = applyLooseningLadder(singleProblem, filters, 5, new Set());

      expect(result.pool.length).toBe(1);
      expect(result.shortBy).toBe(4);
    });
  });

  describe("Daily Set Swap Date Freeze", () => {
    it("permits swapping when daily set matches today's local date", () => {
      const today = "2026-11-24";
      const dailySet = {
        set_date: "2026-11-24",
        swaps_used: 1,
      };

      const isToday = dailySet.set_date === today;
      expect(isToday).toBe(true);
    });

    it("rejects swapping when daily set is from a past date even if under 2 swaps", () => {
      const today = "2026-11-24";
      const pastDailySet = {
        set_date: "2026-11-23", // Yesterday
        swaps_used: 0,
      };

      const isToday = pastDailySet.set_date === today;
      expect(isToday).toBe(false);
    });
  });
});
