import { describe, it, expect } from "vitest";
import {
  seededShuffle,
  matchesFilters,
  applyLooseningLadder,
  CandidateProblem,
} from "../lib/sheets/picker";

describe("Problem Picker & Loosening Ladder", () => {
  it("seededShuffle produces deterministic order given the same seed", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const seed1 = "sheet-1:2026-11-24";
    const seed2 = "sheet-1:2026-11-24";
    const seed3 = "sheet-2:2026-11-24";

    const res1 = seededShuffle(items, seed1);
    const res2 = seededShuffle(items, seed2);
    const res3 = seededShuffle(items, seed3);

    expect(res1).toEqual(res2); // Exactly identical
    expect(res1).not.toEqual(res3); // Different seed yields different permutation
  });

  it("excludes unrated problems when rating filter is specified", () => {
    const unrated: CandidateProblem = { id: "1A", canonical_id: "1A", rating: null };
    const rated: CandidateProblem = { id: "1B", canonical_id: "1B", rating: 1200 };

    expect(matchesFilters(unrated, { rating_min: 1000 })).toBe(false);
    expect(matchesFilters(rated, { rating_min: 1000 })).toBe(true);
  });

  it("matches tag modes 'any' vs 'all'", () => {
    const prob: CandidateProblem = {
      id: "1A",
      canonical_id: "1A",
      tags: ["dp", "greedy"],
    };

    expect(matchesFilters(prob, { tags: ["dp", "trees"], tag_mode: "any" })).toBe(true);
    expect(matchesFilters(prob, { tags: ["dp", "trees"], tag_mode: "all" })).toBe(false);
    expect(matchesFilters(prob, { tags: ["dp", "greedy"], tag_mode: "all" })).toBe(true);
  });

  it("applies loosening ladder step 1 (halves solved_min, doubles solved_max)", () => {
    const candidates: CandidateProblem[] = [
      { id: "1A", canonical_id: "1A", solved_count: 300 },
      { id: "1B", canonical_id: "1B", solved_count: 700 },
    ];

    // Initial filter requires solved_min: 600, target: 2
    const res = applyLooseningLadder(
      candidates,
      { solved_min: 600 },
      2,
      new Set()
    );

    expect(res.stepsTaken).toContain("step_1_solved_counts");
    expect(res.loosenedFilters.solved_min).toBe(300);
    expect(res.pool.length).toBe(2);
    expect(res.shortBy).toBe(0);
  });

  it("applies loosening ladder step 2 (widens rating by 100)", () => {
    const candidates: CandidateProblem[] = [
      { id: "1A", canonical_id: "1A", rating: 1450 },
      { id: "1B", canonical_id: "1B", rating: 1550 },
    ];

    // Initial filter rating 1500-1600, target 2
    const res = applyLooseningLadder(
      candidates,
      { rating_min: 1500, rating_max: 1600 },
      2,
      new Set()
    );

    expect(res.stepsTaken).toContain("step_2_rating_100");
    expect(res.loosenedFilters.rating_min).toBe(1400);
    expect(res.loosenedFilters.rating_max).toBe(1700);
    expect(res.pool.length).toBe(2);
  });

  it("reports shortBy when pool is exhausted after all 6 steps", () => {
    const candidates: CandidateProblem[] = [
      { id: "1A", canonical_id: "1A", rating: 1000 },
    ];

    // Target 5 problems, but only 1 exists
    const res = applyLooseningLadder(
      candidates,
      { rating_min: 1000, rating_max: 1100 },
      5,
      new Set()
    );

    expect(res.shortBy).toBe(4);
    expect(res.pool.length).toBe(1);
  });
});
