import { describe, it, expect } from "vitest";
import {
  matchesProblemFilter,
  filterContests,
  isCompactProblemMatching,
  AnalyzerFilters,
} from "@/lib/analyzer/filter";
import {
  parseUrlState,
  serializeUrlState,
  AnalyzerUrlState,
  DEFAULT_URL_STATE,
} from "@/lib/analyzer/url-state";
import { ResponseProblem, ResponseContest } from "@/lib/providers/codeforces/classify";
import { CompactProblem } from "@/lib/analyzer/compact";

function makeProblem(overrides: Partial<ResponseProblem> = {}): ResponseProblem {
  return {
    id: "cf:1900:A",
    canonical: "cf:1900:A",
    index: "A",
    group: "A",
    name: "Cover in Water",
    rating: 800,
    tags: ["implementation", "brute force"],
    solvedBy: 15000,
    status: "solved_in_contest",
    mode: "C",
    solvedAtSec: 300,
    attempts: 1,
    failed: 0,
    fails: {},
    url: "https://codeforces.com/contest/1900/problem/A",
    ...overrides,
  };
}

describe("Advanced Filters (Tag AND/OR/Exclude + Date Range)", () => {
  describe("Tag AND vs OR Matching", () => {
    it("matches ANY tag in OR mode (default)", () => {
      const p = makeProblem({ tags: ["dp", "greedy"] });
      expect(matchesProblemFilter(p, { tags: ["dp", "math"], tagMode: "or" })).toBe(true);
      expect(matchesProblemFilter(p, { tags: ["math", "geometry"], tagMode: "or" })).toBe(false);
      // Default tagMode is OR
      expect(matchesProblemFilter(p, { tags: ["greedy", "trees"] })).toBe(true);
    });

    it("requires ALL tags in AND mode", () => {
      const p = makeProblem({ tags: ["dp", "greedy", "bitmasks"] });
      expect(matchesProblemFilter(p, { tags: ["dp", "greedy"], tagMode: "and" })).toBe(true);
      expect(matchesProblemFilter(p, { tags: ["dp", "math"], tagMode: "and" })).toBe(false);
      expect(matchesProblemFilter(p, { tags: ["dp", "greedy", "bitmasks"], tagMode: "and" })).toBe(true);
    });

    it("works identically for compact problems", () => {
      const tagDict = ["dp", "greedy", "math", "bitmasks"];
      const cp: CompactProblem = {
        i: "A",
        r: 1200,
        s: 3,
        n: "Test",
        tags: [0, 1], // "dp", "greedy"
        sb: 500,
      };

      expect(isCompactProblemMatching(cp, { tags: ["dp", "math"], tagMode: "or" }, tagDict)).toBe(true);
      expect(isCompactProblemMatching(cp, { tags: ["dp", "greedy"], tagMode: "and" }, tagDict)).toBe(true);
      expect(isCompactProblemMatching(cp, { tags: ["dp", "math"], tagMode: "and" }, tagDict)).toBe(false);
    });
  });

  describe("Excluded Tags (exTags)", () => {
    it("excludes a problem matching any excluded tag", () => {
      const p = makeProblem({ tags: ["dp", "geometry"] });
      expect(matchesProblemFilter(p, { exTags: ["geometry"] })).toBe(false);
      expect(matchesProblemFilter(p, { exTags: ["trees", "graphs"] })).toBe(true);
    });

    it("excluded tag overrides included tag", () => {
      const p = makeProblem({ tags: ["dp", "geometry"] });
      // Included matches "dp", but excluded matches "geometry" -> must be excluded!
      expect(matchesProblemFilter(p, { tags: ["dp"], exTags: ["geometry"] })).toBe(false);
      expect(matchesProblemFilter(p, { tags: ["dp"], tagMode: "and", exTags: ["geometry"] })).toBe(false);
    });

    it("works identically for compact problems with excluded tags", () => {
      const tagDict = ["dp", "geometry", "math"];
      const cp: CompactProblem = {
        i: "B",
        r: 1500,
        s: 1,
        n: "Geometry DP",
        tags: [0, 1], // "dp", "geometry"
        sb: 100,
      };

      expect(isCompactProblemMatching(cp, { tags: ["dp"], exTags: ["geometry"] }, tagDict)).toBe(false);
      expect(isCompactProblemMatching(cp, { tags: ["dp"], exTags: ["math"] }, tagDict)).toBe(true);
    });
  });

  describe("Date Range Filtering (Contest Start Date)", () => {
    const contests: ResponseContest[] = [
      {
        id: "cf:1900",
        name: "Round 911",
        start: "2023-11-26T14:35:00.000Z",
        division: "Div. 2",
        modes: ["C"],
        ratingChange: 50,
        solvedInContest: 2,
        solvedTotal: 3,
        total: 5,
        problems: [makeProblem()],
      },
      {
        id: "cf:1950",
        name: "Round 937",
        start: "2024-03-28T14:35:00.000Z",
        division: "Div. 4",
        modes: ["C"],
        ratingChange: 80,
        solvedInContest: 4,
        solvedTotal: 5,
        total: 7,
        problems: [makeProblem()],
      },
      {
        id: "cf:2000",
        name: "Round 966",
        start: "2024-08-13T14:35:00.000Z",
        division: "Div. 3",
        modes: ["C"],
        ratingChange: -20,
        solvedInContest: 3,
        solvedTotal: 4,
        total: 8,
        problems: [makeProblem()],
      },
    ];

    it("filters contests within date boundaries inclusively", () => {
      // March to August inclusive -> Rounds 937 and 966
      const res1 = filterContests(contests, { from: "2024-03-01", to: "2024-08-31" });
      expect(res1.map((c) => c.id)).toEqual(["cf:1950", "cf:2000"]);

      // Exact day match
      const res2 = filterContests(contests, { from: "2024-03-28", to: "2024-03-28" });
      expect(res2.map((c) => c.id)).toEqual(["cf:1950"]);

      // Only 'from'
      const res3 = filterContests(contests, { from: "2024-01-01" });
      expect(res3.map((c) => c.id)).toEqual(["cf:1950", "cf:2000"]);

      // Only 'to'
      const res4 = filterContests(contests, { to: "2023-12-31" });
      expect(res4.map((c) => c.id)).toEqual(["cf:1900"]);
    });

    it("excludes contests without a valid start date when date filter is active", () => {
      const undatedContest: ResponseContest = {
        id: "cf:9999",
        name: "Undated Round",
        start: null,
        division: "Div. 2",
        modes: ["C"],
        ratingChange: null,
        solvedInContest: 1,
        solvedTotal: 1,
        total: 5,
        problems: [makeProblem()],
      };
      const res = filterContests([undatedContest], { from: "2024-01-01" });
      expect(res).toEqual([]);
    });
  });

  describe("URL Serialization & Parsing Round-Tripping", () => {
    it("round-trips all advanced filter parameters cleanly", () => {
      const original: AnalyzerUrlState = {
        view: "problems",
        sort: "rating",
        dir: "asc",
        status: ["attempted"],
        div: ["Div. 1", "Div. 2"],
        rmin: 1200,
        rmax: 2400,
        tags: ["dp", "greedy"],
        tagMode: "and",
        exTags: ["geometry", "matrices"],
        from: "2024-01-01",
        to: "2024-12-31",
        hide: true,
        page: 3,
        unsolved: "attempted_only",
      };

      const qs = serializeUrlState(original);
      const parsed = parseUrlState(new URLSearchParams(qs.replace(/^\?/, "")));
      expect(parsed).toEqual(original);
    });

    it("falls back to safe defaults on malformed or invalid inputs", () => {
      const malformed = new URLSearchParams(
        "view=invalid_view&dir=invalid_dir&tagMode=invalid_mode&from=bad-date&to=2024/05/01&page=-5&unsolved=garbage"
      );
      const parsed = parseUrlState(malformed);

      expect(parsed.view).toBe("contest");
      expect(parsed.dir).toBe("desc");
      expect(parsed.tagMode).toBe("or");
      expect(parsed.from).toBeNull();
      expect(parsed.to).toBeNull();
      expect(parsed.page).toBe(1);
      expect(parsed.unsolved).toBe("both");
    });
  });
});
