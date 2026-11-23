import { describe, it, expect } from "vitest";
import {
  computeRatingSeries,
  computeRatingHistogram,
  computeTagStrength,
  computeVerdictBreakdown,
  computeActivityHeatmap,
  getHeatmapLevel,
  computePositionPerformance,
} from "../lib/analyzer/analytics";
import { CompactRatingPoint } from "../lib/analyzer/compact";
import { ResponseContest, ResponseProblem } from "../lib/providers/codeforces/classify";
import { ProblemWithContestContext } from "../lib/analyzer/sort";

function makeProblem(overrides: Partial<ResponseProblem> = {}): ResponseProblem {
  const id = overrides.id || "cf:1900:A";
  return {
    id,
    canonical: overrides.canonical ?? id,
    index: "A",
    group: "A",
    name: "Problem A",
    rating: 1000,
    tags: ["math"],
    solvedBy: 5000,
    status: "attempted",
    mode: "C",
    solvedAtSec: null,
    attempts: 3,
    failed: 3,
    fails: { WRONG_ANSWER: 3 },
    url: `https://codeforces.com/contest/1900/problem/${overrides.index || "A"}`,
    ...overrides,
  };
}

function makeProblemWithContext(overrides: Partial<ProblemWithContestContext> = {}): ProblemWithContestContext {
  return {
    ...makeProblem(),
    contestStart: "2024-01-01T14:35:00.000Z",
    contestDivision: "Div. 2",
    contestRatingChange: 15,
    ...overrides,
  };
}

function makeContest(overrides: Partial<ResponseContest> = {}): ResponseContest {
  return {
    id: "cf:1900",
    name: "Round 1900",
    start: "2024-01-01T14:35:00.000Z",
    division: "Div. 2",
    modes: ["C"],
    ratingChange: 15,
    solvedInContest: 1,
    solvedTotal: 1,
    total: 5,
    problems: [],
    ...overrides,
  };
}

describe("Analytics Pure Logic", () => {
  describe("computeRatingSeries", () => {
    it("returns empty array for empty or missing input", () => {
      expect(computeRatingSeries()).toEqual([]);
      expect(computeRatingSeries(null)).toEqual([]);
      expect(computeRatingSeries([])).toEqual([]);
    });

    it("sorts points chronologically and calculates rating deltas", () => {
      const history: CompactRatingPoint[] = [
        { cId: 102, name: "Round 2", time: 1600005000, oldR: 1550, newR: 1620 },
        { cId: 101, name: "Round 1", time: 1600000000, oldR: 1500, newR: 1550 },
      ];

      const series = computeRatingSeries(history);
      expect(series).toHaveLength(2);
      expect(series[0].contestId).toBe(101);
      expect(series[0].oldRating).toBe(1500);
      expect(series[0].newRating).toBe(1550);
      expect(series[0].delta).toBe(50);
      expect(series[0].date).toBe(new Date(1600000000 * 1000).toISOString());

      expect(series[1].contestId).toBe(102);
      expect(series[1].oldRating).toBe(1550);
      expect(series[1].newRating).toBe(1620);
      expect(series[1].delta).toBe(70);
    });
  });

  describe("computeRatingHistogram", () => {
    it("creates buckets from 800 to 3500 and Unrated", () => {
      const buckets = computeRatingHistogram([]);
      expect(buckets.length).toBe(29); // (3500 - 800)/100 + 1 = 28 + 1 (Unrated) = 29
      expect(buckets[0].rating).toBe("800");
      expect(buckets[buckets.length - 2].rating).toBe("3500");
      expect(buckets[buckets.length - 1].rating).toBe("Unrated");
    });

    it("places problems in appropriate buckets and separates contest vs upsolve", () => {
      const problems: ResponseProblem[] = [
        makeProblem({
          id: "100_A",
          index: "A",
          name: "Problem A",
          rating: 850,
          status: "solved_in_contest",
        }),
        makeProblem({
          id: "100_B",
          index: "B",
          name: "Problem B",
          rating: 800,
          status: "upsolved",
        }),
        makeProblem({
          id: "100_C",
          index: "C",
          name: "Problem C",
          rating: 1420,
          status: "attempted",
        }),
        makeProblem({
          id: "100_D",
          index: "D",
          name: "Problem D",
          rating: null,
          status: "solved_in_contest",
        }),
      ];

      const buckets = computeRatingHistogram(problems);
      const b800 = buckets.find((b) => b.rating === "800")!;
      expect(b800.solvedInContest).toBe(1); // 850 floors to 800
      expect(b800.upsolved).toBe(1); // 800 floors to 800
      expect(b800.totalSolved).toBe(2);

      const b1400 = buckets.find((b) => b.rating === "1400")!;
      expect(b1400.attempted).toBe(1);
      expect(b1400.totalSolved).toBe(0);

      const bUnrated = buckets.find((b) => b.rating === "Unrated")!;
      expect(bUnrated.solvedInContest).toBe(1);
      expect(bUnrated.totalSolved).toBe(1);
    });

    it("deduplicates twin problems sharing canonical ID", () => {
      const problems: ResponseProblem[] = [
        makeProblem({
          id: "100_C",
          canonical: "100_C",
          index: "C",
          name: "Twin Problem",
          rating: 1200,
          status: "solved_in_contest",
        }),
        makeProblem({
          id: "101_A",
          canonical: "100_C",
          index: "A",
          name: "Twin Problem",
          rating: 1200,
          status: "solved_in_contest",
        }),
      ];

      const buckets = computeRatingHistogram(problems);
      const b1200 = buckets.find((b) => b.rating === "1200")!;
      expect(b1200.totalSolved).toBe(1); // Twin deduplicated!
    });
  });

  describe("computeTagStrength", () => {
    it("aggregates tags, calculates solve rates, and sorts by totalSolved desc", () => {
      const problems: ResponseProblem[] = [
        makeProblem({
          id: "1",
          name: "P1",
          tags: ["dp", "greedy"],
          status: "solved_in_contest",
        }),
        makeProblem({
          id: "2",
          name: "P2",
          tags: ["dp"],
          status: "upsolved",
        }),
        makeProblem({
          id: "3",
          name: "P3",
          tags: ["graphs"],
          status: "attempted",
        }),
        makeProblem({
          id: "4",
          name: "P4",
          tags: ["greedy"],
          status: "attempted",
        }),
      ];

      const tags = computeTagStrength(problems);
      expect(tags).toHaveLength(3);

      // dp: 2 solved (1 contest, 1 upsolve), 0 attempted only -> total 2, solveRate 1.0
      expect(tags[0].tag).toBe("dp");
      expect(tags[0].totalSolved).toBe(2);
      expect(tags[0].solveRate).toBe(1);

      // greedy: 1 solved, 1 attempted -> total 2, solveRate 0.5
      expect(tags[1].tag).toBe("greedy");
      expect(tags[1].totalSolved).toBe(1);
      expect(tags[1].solveRate).toBe(0.5);

      // graphs: 0 solved, 1 attempted -> total 1, solveRate 0.0
      expect(tags[2].tag).toBe("graphs");
      expect(tags[2].totalSolved).toBe(0);
      expect(tags[2].solveRate).toBe(0);
    });

    it("deduplicates twin problems with identical tags", () => {
      const problems: ResponseProblem[] = [
        makeProblem({
          id: "1",
          canonical: "canon_1",
          name: "P1",
          tags: ["math"],
          status: "solved_in_contest",
        }),
        makeProblem({
          id: "2",
          canonical: "canon_1",
          name: "P1",
          tags: ["math"],
          status: "solved_in_contest",
        }),
      ];

      const tags = computeTagStrength(problems);
      expect(tags[0].tag).toBe("math");
      expect(tags[0].totalSolved).toBe(1);
      expect(tags[0].totalEncountered).toBe(1);
    });
  });

  describe("computeVerdictBreakdown", () => {
    it("computes breakdown from verdictCounts when provided", () => {
      const verdictCounts = {
        OK: 50,
        WRONG_ANSWER: 30,
        TIME_LIMIT_EXCEEDED: 20,
      };

      const breakdown = computeVerdictBreakdown([], verdictCounts);
      expect(breakdown.totalSubmissions).toBe(100);
      expect(breakdown.items[0].verdict).toBe("OK");
      expect(breakdown.items[0].abbreviation).toBe("AC");
      expect(breakdown.items[0].count).toBe(50);
      expect(breakdown.items[0].percentage).toBe(50);

      expect(breakdown.items[1].abbreviation).toBe("WA");
      expect(breakdown.items[1].count).toBe(30);
      expect(breakdown.items[1].percentage).toBe(30);

      expect(breakdown.items[2].abbreviation).toBe("TLE");
      expect(breakdown.items[2].count).toBe(20);
      expect(breakdown.items[2].percentage).toBe(20);
    });

    it("falls back to problem statuses and fails when verdictCounts is empty", () => {
      const problems: ResponseProblem[] = [
        makeProblem({
          id: "1",
          name: "P1",
          status: "solved_in_contest",
          fails: { WRONG_ANSWER: 2 },
        }),
        makeProblem({
          id: "2",
          name: "P2",
          status: "attempted",
          fails: { TIME_LIMIT_EXCEEDED: 1 },
        }),
      ];

      const breakdown = computeVerdictBreakdown(problems);
      expect(breakdown.totalSubmissions).toBe(4); // 1 AC + 2 WA + 1 TLE
      expect(breakdown.items[0].verdict).toBe("OK");
      expect(breakdown.items[0].count).toBe(1);
      expect(breakdown.items[0].percentage).toBe(25);
    });
  });

  describe("computeActivityHeatmap", () => {
    it("computes 0..4 levels correctly", () => {
      expect(getHeatmapLevel(0)).toBe(0);
      expect(getHeatmapLevel(1)).toBe(1);
      expect(getHeatmapLevel(2)).toBe(1);
      expect(getHeatmapLevel(3)).toBe(2);
      expect(getHeatmapLevel(5)).toBe(2);
      expect(getHeatmapLevel(6)).toBe(3);
      expect(getHeatmapLevel(9)).toBe(3);
      expect(getHeatmapLevel(10)).toBe(4);
    });

    it("calculates days array, total submissions, max streak, and current streak", () => {
      const endDate = new Date(Date.UTC(2026, 10, 23)); // Nov 23, 2026
      const activity: Record<string, number> = {
        "2026-11-21": 3,
        "2026-11-22": 5,
        "2026-11-23": 1,
        "2026-11-10": 2,
        "2026-11-11": 4,
        "2026-11-12": 1,
        "2026-11-13": 8, // 4-day streak
      };

      const heatmap = computeActivityHeatmap(activity, undefined, 30, endDate);
      expect(heatmap.days).toHaveLength(30);
      expect(heatmap.days[heatmap.days.length - 1].date).toBe("2026-11-23");
      expect(heatmap.days[heatmap.days.length - 1].count).toBe(1);
      expect(heatmap.days[heatmap.days.length - 1].level).toBe(1);

      expect(heatmap.totalSubmissions).toBe(24);
      expect(heatmap.maxStreak).toBe(4); // Nov 10-13
      expect(heatmap.currentStreak).toBe(3); // Nov 21-23
    });

    it("falls back to problem contestStart dates when activity record is absent", () => {
      const endDate = new Date(Date.UTC(2026, 10, 23));
      const problems: ProblemWithContestContext[] = [
        makeProblemWithContext({ contestStart: "2026-11-23T10:00:00Z" }),
        makeProblemWithContext({ contestStart: "2026-11-23T12:00:00Z" }),
        makeProblemWithContext({ contestStart: "2026-11-22T10:00:00Z" }),
      ];

      const heatmap = computeActivityHeatmap(undefined, problems, 7, endDate);
      expect(heatmap.days).toHaveLength(7);
      expect(heatmap.totalSubmissions).toBe(3);
      const today = heatmap.days[heatmap.days.length - 1];
      expect(today.date).toBe("2026-11-23");
      expect(today.count).toBe(2);
      expect(heatmap.currentStreak).toBe(2);
    });
  });

  describe("computePositionPerformance", () => {
    it("groups problem positions into A through F+ and computes median/average solve times", () => {
      const contests: ResponseContest[] = [
        makeContest({
          id: "cf:1",
          name: "Div 2",
          problems: [
            makeProblem({ id: "1_A", index: "A", name: "A", status: "solved_in_contest", solvedAtSec: 300 }),
            makeProblem({ id: "1_B", index: "B", name: "B", status: "solved_in_contest", solvedAtSec: 900 }),
            makeProblem({ id: "1_C", index: "C", name: "C", status: "attempted" }),
          ],
        }),
        makeContest({
          id: "cf:2",
          name: "Div 2",
          problems: [
            makeProblem({ id: "2_A", index: "A1", name: "A1", status: "solved_in_contest", solvedAtSec: 500 }),
            makeProblem({ id: "2_B", index: "B", name: "B", status: "upsolved" }),
            makeProblem({ id: "2_F", index: "F1", name: "F1", status: "never" }),
          ],
        }),
      ];

      const perf = computePositionPerformance(contests);
      expect(perf).toHaveLength(6);

      // Pos A (includes A and A1)
      const posA = perf.find((p) => p.positionKey === "A")!;
      expect(posA.totalEncountered).toBe(2);
      expect(posA.solvedInContest).toBe(2);
      expect(posA.totalSolved).toBe(2);
      expect(posA.solveRate).toBe(1);
      expect(posA.medianTimeToSolveSec).toBe(400); // (300 + 500) / 2
      expect(posA.averageTimeToSolveSec).toBe(400);

      // Pos B
      const posB = perf.find((p) => p.positionKey === "B")!;
      expect(posB.totalEncountered).toBe(2);
      expect(posB.solvedInContest).toBe(1);
      expect(posB.upsolved).toBe(1);
      expect(posB.totalSolved).toBe(2);
      expect(posB.solveRate).toBe(1);
      expect(posB.medianTimeToSolveSec).toBe(900);

      // Pos C
      const posC = perf.find((p) => p.positionKey === "C")!;
      expect(posC.totalEncountered).toBe(1);
      expect(posC.totalSolved).toBe(0);
      expect(posC.solveRate).toBe(0);
      expect(posC.medianTimeToSolveSec).toBeNull();

      // Pos F+
      const posF = perf.find((p) => p.positionKey === "F+")!;
      expect(posF.totalEncountered).toBe(1);
      expect(posF.totalSolved).toBe(0);
    });
  });
});
