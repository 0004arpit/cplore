import { describe, it, expect } from "vitest";
import { compareProblemRating, sortProblems, sortContests, ProblemWithContestContext } from "../lib/analyzer/sort";
import { filterContests, flattenAndFilterProblems, matchesProblemFilter } from "../lib/analyzer/filter";
import { paginateItems } from "../lib/analyzer/paginate";
import { parseUrlState, serializeUrlState } from "../lib/analyzer/url-state";
import { ResponseContest, ResponseProblem } from "../lib/providers/codeforces/classify";

describe("Analyzer pure helper functions", () => {
  describe("compareProblemRating", () => {
    it("sorts unrated problems (rating null) LAST in ascending order", () => {
      const ratings = [1500, null, 800, null, 2100];
      const sortedAsc = [...ratings].sort((a, b) => compareProblemRating(a, b, "asc"));
      expect(sortedAsc).toEqual([800, 1500, 2100, null, null]);
    });

    it("sorts unrated problems (rating null) FIRST in descending order", () => {
      const ratings = [1500, null, 800, null, 2100];
      const sortedDesc = [...ratings].sort((a, b) => compareProblemRating(a, b, "desc"));
      expect(sortedDesc).toEqual([null, null, 2100, 1500, 800]);
    });

    it("handles two nulls equality cleanly", () => {
      expect(compareProblemRating(null, null, "asc")).toBe(0);
      expect(compareProblemRating(null, null, "desc")).toBe(0);
    });
  });

  describe("paginateItems", () => {
    it("pages 20 items per page by default", () => {
      const items = Array.from({ length: 45 }, (_, i) => i + 1);
      const page1 = paginateItems(items, 1, 20);
      expect(page1.items.length).toBe(20);
      expect(page1.items[0]).toBe(1);
      expect(page1.items[19]).toBe(20);
      expect(page1.totalPages).toBe(3);
      expect(page1.currentPage).toBe(1);

      const page2 = paginateItems(items, 2, 20);
      expect(page2.items.length).toBe(20);
      expect(page2.items[0]).toBe(21);
      expect(page2.items[19]).toBe(40);

      const page3 = paginateItems(items, 3, 20);
      expect(page3.items.length).toBe(5);
      expect(page3.items[0]).toBe(41);
    });

    it("safely handles out-of-bounds page numbers", () => {
      const items = [1, 2, 3];
      const resHigh = paginateItems(items, 99, 20);
      expect(resHigh.currentPage).toBe(1);
      expect(resHigh.items).toEqual([1, 2, 3]);

      const resZero = paginateItems(items, 0, 20);
      expect(resZero.currentPage).toBe(1);
    });
  });

  describe("filterContests & matchesProblemFilter", () => {
    const dummyProblem: ResponseProblem = {
      id: "cf:1900:A",
      canonical: "cf:1900:A",
      index: "A",
      group: "A",
      name: "Line Trip",
      rating: 800,
      tags: ["greedy", "math"],
      solvedBy: 15000,
      status: "solved_in_contest",
      mode: "C",
      solvedAtSec: 300,
      attempts: 1,
      failed: 0,
      fails: {},
      url: "https://codeforces.com/contest/1900/problem/A",
    };

    it("filters by status", () => {
      expect(matchesProblemFilter(dummyProblem, { status: ["solved_in_contest"] })).toBe(true);
      expect(matchesProblemFilter(dummyProblem, { status: ["attempted", "never"] })).toBe(false);
    });

    it("filters by hideSolved", () => {
      expect(matchesProblemFilter(dummyProblem, { hideSolved: true })).toBe(false);
      const unsolved = { ...dummyProblem, status: "attempted" as const };
      expect(matchesProblemFilter(unsolved, { hideSolved: true })).toBe(true);
    });

    it("filters by tags with OR logic", () => {
      expect(matchesProblemFilter(dummyProblem, { tags: ["math", "dp"] })).toBe(true);
      expect(matchesProblemFilter(dummyProblem, { tags: ["graphs", "geometry"] })).toBe(false);
    });

    it("filters by rating range", () => {
      expect(matchesProblemFilter(dummyProblem, { ratingMin: 700, ratingMax: 900 })).toBe(true);
      expect(matchesProblemFilter(dummyProblem, { ratingMin: 900 })).toBe(false);
      expect(matchesProblemFilter(dummyProblem, { ratingMax: 700 })).toBe(false);
    });
  });

  describe("parseUrlState & serializeUrlState (URL query persistence)", () => {
    it("round-trips URL state correctly", () => {
      const searchParams = new URLSearchParams(
        "?view=problems&sort=rating&dir=desc&status=attempted,never&div=div2,edu&rmin=800&rmax=1600&tags=dp,math&hide=1&page=2"
      );

      const parsed = parseUrlState(searchParams);
      expect(parsed.view).toBe("problems");
      expect(parsed.sort).toBe("rating");
      expect(parsed.dir).toBe("desc");
      expect(parsed.status).toEqual(["attempted", "never"]);
      expect(parsed.div).toEqual(["div2", "edu"]);
      expect(parsed.rmin).toBe(800);
      expect(parsed.rmax).toBe(1600);
      expect(parsed.tags).toEqual(["dp", "math"]);
      expect(parsed.hide).toBe(true);
      expect(parsed.page).toBe(2);

      const serialized = serializeUrlState(parsed);
      const parsedAgain = parseUrlState(new URLSearchParams(serialized));
      expect(parsedAgain).toEqual(parsed);
    });

    it("sanitizes invalid or malicious inputs to safe defaults without crashing", () => {
      const searchParams = new URLSearchParams(
        "?view=hacked&sort=&dir=invalid&status=fake_status&page=-5&rmin=notanumber"
      );

      const parsed = parseUrlState(searchParams);
      expect(parsed.view).toBe("contest");
      expect(parsed.dir).toBe("desc");
      expect(parsed.status).toEqual([]);
      expect(parsed.page).toBe(1);
      expect(parsed.rmin).toBeNull();
    });
  });
});

