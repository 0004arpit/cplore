import { describe, it, expect } from "vitest";
import {
  CompactAnalyzerPayload,
  CompactContest,
  mergePhase2IntoCompact,
  Phase2Payload,
} from "../lib/analyzer/compact";
import { compareRatingChange } from "../lib/analyzer/sort";
import { sortContestRows } from "../lib/analyzer/contest-boxes";

function createMockCompactPayload(overrides?: Partial<CompactAnalyzerPayload>): CompactAnalyzerPayload {
  const defaultContests: CompactContest[] = [
    {
      id: "cf:1900",
      name: "Codeforces Round 900 (Div. 3)",
      date: "2023-09-21T14:35:00Z",
      div: "div3",
      modes: ["L"],
      delta: null,
      st: 4,
      sa: 5,
      tot: 7,
      problems: [
        {
          i: "A",
          r: 800,
          s: 3,
          m: "C",
          t: 300,
          f: 0,
          a: 1,
          n: "How Much Does Daytona Cost?",
          tags: [0],
          sb: 25000,
        },
      ],
    },
    {
      id: "cf:1901",
      name: "Educational Codeforces Round 158",
      date: "2023-11-24T14:35:00Z",
      div: "edu",
      modes: ["L"],
      delta: null,
      st: 3,
      sa: 4,
      tot: 6,
      problems: [
        {
          i: "A",
          r: 900,
          s: 3,
          m: "C",
          t: 450,
          f: 1,
          a: 2,
          n: "Line Trip",
          tags: [1],
          sb: 22000,
        },
      ],
    },
    {
      id: "cf:1902",
      name: "Codeforces Round 902 (Div. 2)",
      date: "2023-12-03T14:35:00Z",
      div: "div2",
      modes: ["V"],
      delta: null,
      st: 2,
      sa: 3,
      tot: 6,
      problems: [
        {
          i: "A",
          r: 1000,
          s: 2,
          m: "P",
          t: undefined,
          f: 2,
          a: 3,
          n: "Binary Imbalance",
          tags: [0],
          sb: 18000,
        },
      ],
    },
  ];

  return {
    handle: "testuser",
    displayHandle: "TestUser",
    rank: null,
    rating: null,
    maxRank: null,
    maxRating: null,
    ageMinutes: 0,
    serverFetchedAt: Date.now(),
    tagDict: ["math", "greedy"],
    contests: defaultContests,
    phase2Status: "pending",
    ...overrides,
  };
}

describe("Phase 2 Progressive Streaming & Merging Logic", () => {
  it("merges Phase 2 profile and per-contest deltas into Phase 1 state", () => {
    const phase1 = createMockCompactPayload();
    const phase2: Phase2Payload = {
      profile: {
        rating: 1850,
        maxRating: 1920,
        rank: "candidate master",
        maxRank: "candidate master",
      },
      ratingChanges: {
        "cf:1900": 45,
        "cf:1901": -15,
      },
    };

    const merged = mergePhase2IntoCompact(phase1, phase2);

    // Profile merged
    expect(merged.rating).toBe(1850);
    expect(merged.maxRating).toBe(1920);
    expect(merged.rank).toBe("candidate master");
    expect(merged.maxRank).toBe("candidate master");
    expect(merged.phase2Status).toBe("loaded");

    // Contests deltas merged
    const c1900 = merged.contests.find((c) => c.id === "cf:1900");
    const c1901 = merged.contests.find((c) => c.id === "cf:1901");
    const c1902 = merged.contests.find((c) => c.id === "cf:1902");

    expect(c1900?.delta).toBe(45);
    expect(c1901?.delta).toBe(-15);
    expect(c1902?.delta).toBeNull(); // Not in ratingChanges (e.g. virtual round)

    // Unmodified fields preserved
    expect(merged.handle).toBe("testuser");
    expect(merged.displayHandle).toBe("TestUser");
    expect(merged.contests.length).toBe(3);
    expect(c1900?.problems.length).toBe(1);
    expect(c1900?.problems[0].n).toBe("How Much Does Daytona Cost?");
  });

  it("is idempotent: merging the same Phase 2 data multiple times produces identical state", () => {
    const phase1 = createMockCompactPayload();
    const phase2: Phase2Payload = {
      profile: {
        rating: 2100,
        maxRating: 2150,
        rank: "master",
        maxRank: "master",
      },
      ratingChanges: {
        "cf:1900": 30,
      },
    };

    const mergedOnce = mergePhase2IntoCompact(phase1, phase2);
    const mergedTwice = mergePhase2IntoCompact(mergedOnce, phase2);

    expect(mergedTwice).toEqual(mergedOnce);
  });

  it("handles garbage or empty inputs gracefully without throwing", () => {
    const phase1 = createMockCompactPayload();

    // Null or undefined phase2
    expect(mergePhase2IntoCompact(phase1, null as any)).toEqual(phase1);
    expect(mergePhase2IntoCompact(phase1, undefined as any)).toEqual(phase1);
    expect(mergePhase2IntoCompact(phase1, {} as any)).toEqual(phase1);

    // Malformed phase2 with missing ratingChanges or profile
    const partialPhase2: any = { profile: { rating: 1200 } };
    const merged = mergePhase2IntoCompact(phase1, partialPhase2);
    expect(merged.rating).toBe(1200);
    expect(merged.contests).toEqual(phase1.contests);
  });

  describe("Null-Safe Rating-Change Sorting", () => {
    it("pure comparator compareRatingChange sorts null last ascending and first descending", () => {
      // Ascending: negative < zero < positive < null (nulls strictly last)
      expect(compareRatingChange(-20, 10, "asc")).toBeLessThan(0);
      expect(compareRatingChange(10, -20, "asc")).toBeGreaterThan(0);
      expect(compareRatingChange(null, 10, "asc")).toBeGreaterThan(0); // null comes after positive
      expect(compareRatingChange(10, null, "asc")).toBeLessThan(0); // positive comes before null
      expect(compareRatingChange(null, -50, "asc")).toBeGreaterThan(0); // null comes after negative
      expect(compareRatingChange(-50, null, "asc")).toBeLessThan(0); // negative comes before null
      expect(compareRatingChange(null, null, "asc")).toBe(0); // both null equal

      // Descending: null < positive < zero < negative (nulls strictly first, larger numbers first)
      expect(compareRatingChange(50, -10, "desc")).toBeLessThan(0); // 50 comes before -10
      expect(compareRatingChange(null, 50, "desc")).toBeLessThan(0); // null comes before positive
      expect(compareRatingChange(50, null, "desc")).toBeGreaterThan(0); // positive comes after null
      expect(compareRatingChange(null, -10, "desc")).toBeLessThan(0); // null comes before negative
      expect(compareRatingChange(-10, null, "desc")).toBeGreaterThan(0); // negative comes after null
      expect(compareRatingChange(null, null, "desc")).toBe(0);
    });

    it("sorts contest rows cleanly during loading when all deltas are null without NaN or exceptions", () => {
      const phase1 = createMockCompactPayload();
      // All deltas are null
      expect(phase1.contests.every((c) => c.delta === null)).toBe(true);

      const sortedAsc = sortContestRows(phase1.contests, "ratingChange", "asc");
      expect(sortedAsc.length).toBe(3);

      const sortedDesc = sortContestRows(phase1.contests, "ratingChange", "desc");
      expect(sortedDesc.length).toBe(3);

      // Invariant: when all deltas are null, tie-breaker orders by date descending (newest first)
      expect(sortedAsc[0].id).toBe("cf:1902"); // Dec 2023
      expect(sortedAsc[1].id).toBe("cf:1901"); // Nov 2023
      expect(sortedAsc[2].id).toBe("cf:1900"); // Sep 2023
    });

    it("sorts merged contest rows with mixed positive, negative, and null deltas accurately", () => {
      const contests: CompactContest[] = [
        { id: "c1", name: "Contest 1", date: "2023-01-01T00:00:00Z", div: null, modes: ["L"], delta: -25, st: 1, sa: 1, tot: 5, problems: [] },
        { id: "c2", name: "Contest 2", date: "2023-02-01T00:00:00Z", div: null, modes: ["L"], delta: 80, st: 4, sa: 4, tot: 5, problems: [] },
        { id: "c3", name: "Contest 3", date: "2023-03-01T00:00:00Z", div: null, modes: ["V"], delta: null, st: 2, sa: 2, tot: 5, problems: [] }, // null delta
        { id: "c4", name: "Contest 4", date: "2023-04-01T00:00:00Z", div: null, modes: ["L"], delta: 0, st: 2, sa: 2, tot: 5, problems: [] },
        { id: "c5", name: "Contest 5", date: "2023-05-01T00:00:00Z", div: null, modes: ["L"], delta: -5, st: 2, sa: 2, tot: 5, problems: [] },
      ];

      // Ascending sort: -25, -5, 0, 80, null (null strictly last)
      const sortedAsc = sortContestRows(contests, "ratingChange", "asc");
      expect(sortedAsc.map((c) => c.delta)).toEqual([-25, -5, 0, 80, null]);
      expect(sortedAsc[4].id).toBe("c3"); // null is strictly last

      // Descending sort: null, 80, 0, -5, -25 (null strictly first)
      const sortedDesc = sortContestRows(contests, "ratingChange", "desc");
      expect(sortedDesc.map((c) => c.delta)).toEqual([null, 80, 0, -5, -25]);
      expect(sortedDesc[0].id).toBe("c3"); // null is strictly first
    });
  });

  describe("Failure and Retry State Machine Transitions (Option A)", () => {
    it("transitions from pending to failed when second call fails, keeping Phase 1 contest list intact", () => {
      let state = createMockCompactPayload({ phase2Status: "pending" });

      // Simulating Option A failure transition
      const handlePhase2Failed = (current: CompactAnalyzerPayload): CompactAnalyzerPayload => {
        return {
          ...current,
          phase2Status: "failed",
        };
      };

      state = handlePhase2Failed(state);
      expect(state.phase2Status).toBe("failed");
      // Contest list is completely intact
      expect(state.contests.length).toBe(3);
      // Rating remains null (never invented or stale)
      expect(state.rating).toBeNull();
      expect(state.maxRating).toBeNull();
    });

    it("transitions from failed to pending on retry, and to loaded when retry succeeds", () => {
      let state = createMockCompactPayload({ phase2Status: "failed" });

      // 1. User clicks retry -> status reverts to pending
      state = { ...state, phase2Status: "pending" };
      expect(state.phase2Status).toBe("pending");

      // 2. Retry succeeds -> merges data and status becomes loaded
      const retryResult: Phase2Payload = {
        profile: {
          rating: 2400,
          maxRating: 2450,
          rank: "grandmaster",
          maxRank: "grandmaster",
        },
        ratingChanges: {
          "cf:1900": 75,
        },
      };

      state = mergePhase2IntoCompact(state, retryResult);
      expect(state.phase2Status).toBe("loaded");
      expect(state.rating).toBe(2400);
      expect(state.contests.find((c) => c.id === "cf:1900")?.delta).toBe(75);
    });
  });
});
