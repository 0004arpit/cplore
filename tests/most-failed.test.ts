import { describe, it, expect } from "vitest";
import {
  getMostFailedProblems,
  compareMostFailed,
  formatVerdictBreakdown,
  paginateMostFailed,
  MostFailedProblem,
} from "@/lib/analyzer/most-failed";
import { ResponseContest, ResponseProblem } from "@/lib/providers/codeforces/classify";

function makeProblem(overrides: Partial<ResponseProblem> = {}): ResponseProblem {
  return {
    id: "cf:1900:A",
    canonical: "cf:1900:A",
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
    url: "https://codeforces.com/contest/1900/problem/A",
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

describe("Most-Failed List Pure Ranking Logic", () => {
  it("excludes problems with failed === 0", () => {
    const p1 = makeProblem({ id: "cf:1900:A", failed: 0, attempts: 1, status: "solved_in_contest" });
    const p2 = makeProblem({ id: "cf:1900:B", failed: 0, attempts: 0, status: "never" });
    const p3 = makeProblem({ id: "cf:1900:C", failed: 2, attempts: 3, status: "attempted" });

    const c = makeContest({ problems: [p1, p2, p3] });
    const result = getMostFailedProblems([c], {});

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("cf:1900:C");
  });

  it("sorts RED (attempted) problems first, regardless of failed count", () => {
    // p1 has 10 failures, but was eventually upsolved (GOLD)
    const p1: MostFailedProblem = {
      id: "cf:1900:A",
      contestId: "cf:1900",
      contestName: "R1900",
      contestStart: "2024-01-01T00:00:00Z",
      contestDivision: "Div. 2",
      index: "A",
      name: "Solved with 10 fails",
      rating: 1500,
      status: "upsolved",
      failed: 10,
      attempts: 11,
      fails: { WRONG_ANSWER: 10 },
      url: "",
      tags: [],
    };

    // p2 has only 2 failures, but is RED (attempted, never accepted)
    const p2: MostFailedProblem = {
      id: "cf:1900:B",
      contestId: "cf:1900",
      contestName: "R1900",
      contestStart: "2024-01-01T00:00:00Z",
      contestDivision: "Div. 2",
      index: "B",
      name: "Unresolved with 2 fails",
      rating: 1200,
      status: "attempted",
      failed: 2,
      attempts: 2,
      fails: { WRONG_ANSWER: 2 },
      url: "",
      tags: [],
    };

    const sorted = [p1, p2].sort(compareMostFailed);
    expect(sorted[0].id).toBe("cf:1900:B"); // Red first!
    expect(sorted[1].id).toBe("cf:1900:A");
  });

  it("ranks by failed count desc when both are red or both are resolved", () => {
    const p1: MostFailedProblem = {
      id: "cf:1900:A",
      contestId: "cf:1900",
      contestName: "R1900",
      contestStart: "2024-01-01T00:00:00Z",
      contestDivision: "Div. 2",
      index: "A",
      name: "Red 2 fails",
      rating: 1200,
      status: "attempted",
      failed: 2,
      attempts: 2,
      fails: {},
      url: "",
      tags: [],
    };

    const p2: MostFailedProblem = {
      id: "cf:1900:B",
      contestId: "cf:1900",
      contestName: "R1900",
      contestStart: "2024-01-01T00:00:00Z",
      contestDivision: "Div. 2",
      index: "B",
      name: "Red 5 fails",
      rating: 1200,
      status: "attempted",
      failed: 5,
      attempts: 5,
      fails: {},
      url: "",
      tags: [],
    };

    const sorted = [p1, p2].sort(compareMostFailed);
    expect(sorted[0].id).toBe("cf:1900:B"); // 5 fails > 2 fails
    expect(sorted[1].id).toBe("cf:1900:A");
  });

  it("applies tie-breakers in exact order: attempts desc, rating desc (nulls last), contest date desc", () => {
    const base: MostFailedProblem = {
      id: "cf:100:A",
      contestId: "cf:100",
      contestName: "R100",
      contestStart: "2024-01-01T00:00:00Z",
      contestDivision: "Div. 2",
      index: "A",
      name: "Base",
      rating: 1500,
      status: "attempted",
      failed: 4,
      attempts: 5,
      fails: {},
      url: "",
      tags: [],
    };

    // Equal failed, higher attempts
    const pMoreAttempts = { ...base, id: "cf:100:B", attempts: 8 };
    expect(compareMostFailed(pMoreAttempts, base)).toBeLessThan(0);

    // Equal failed & attempts, higher rating
    const pHigherRating = { ...base, id: "cf:100:C", rating: 1800 };
    expect(compareMostFailed(pHigherRating, base)).toBeLessThan(0);

    // Equal failed & attempts, unrated (null) sorts last
    const pUnrated = { ...base, id: "cf:100:D", rating: null };
    expect(compareMostFailed(base, pUnrated)).toBeLessThan(0);

    // Equal failed, attempts & rating, newer contest date
    const pNewerDate = { ...base, id: "cf:200:A", contestStart: "2024-06-01T00:00:00Z" };
    expect(compareMostFailed(pNewerDate, base)).toBeLessThan(0);
  });

  it("filters to unresolved only when toggle is active", () => {
    const pRed = makeProblem({ id: "cf:1900:A", status: "attempted", failed: 3 });
    const pUpsolved = makeProblem({ id: "cf:1900:B", status: "upsolved", failed: 5 });
    const c = makeContest({ problems: [pRed, pUpsolved] });

    const all = getMostFailedProblems([c], {}, false);
    expect(all).toHaveLength(2);

    const unresolved = getMostFailedProblems([c], {}, true);
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0].id).toBe("cf:1900:A");
  });

  it("formats verdict breakdown string accurately", () => {
    expect(formatVerdictBreakdown({ WRONG_ANSWER: 3, TIME_LIMIT_EXCEEDED: 1 })).toBe("3 WA, 1 TLE");
    expect(formatVerdictBreakdown({ COMPILATION_ERROR: 2 })).toBe("2 CE");
    expect(formatVerdictBreakdown({})).toBe("0 failures");
  });

  it("strictly paginates at 20 rows per page", () => {
    const problems: MostFailedProblem[] = Array.from({ length: 45 }, (_, i) => ({
      id: `cf:1000:${i}`,
      contestId: "cf:1000",
      contestName: "R1000",
      contestStart: "2024-01-01T00:00:00Z",
      contestDivision: "Div. 2",
      index: String(i),
      name: `Problem ${i}`,
      rating: 1000 + i,
      status: "attempted",
      failed: 50 - i,
      attempts: 50 - i,
      fails: {},
      url: "",
      tags: [],
    }));

    const page1 = paginateMostFailed(problems, 1, 20);
    expect(page1.items).toHaveLength(20);
    expect(page1.currentPage).toBe(1);
    expect(page1.totalPages).toBe(3);
    expect(page1.currentPage < page1.totalPages).toBe(true);
    expect(page1.currentPage > 1).toBe(false);

    const page3 = paginateMostFailed(problems, 3, 20);
    expect(page3.items).toHaveLength(5);
    expect(page3.currentPage).toBe(3);
    expect(page3.currentPage < page3.totalPages).toBe(false);
    expect(page3.currentPage > 1).toBe(true);
  });
});
