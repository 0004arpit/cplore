import { describe, it, expect } from "vitest";
import { parseUrlState, serializeUrlState, AnalyzerUrlState, DEFAULT_URL_STATE } from "../lib/analyzer/url-state";
import { sortContestRows, ContestSortKey, UnsolvedMode } from "../lib/analyzer/contest-boxes";
import { paginateItems } from "../lib/analyzer/paginate";
import { CompactContest } from "../lib/analyzer/compact";

describe("Controls Logic Pure Unit Tests (Step 2)", () => {
  describe("1. URL Param Parse and Serialize Round Trip", () => {
    it("round-trips all sort keys, filters, and pagination cleanly", () => {
      const state: AnalyzerUrlState = {
        view: "problems",
        sort: "lowestUnsolved",
        dir: "asc",
        status: ["solved_in_contest", "attempted"],
        div: ["Div. 1", "Div. 2"],
        rmin: 1200,
        rmax: 2400,
        tags: ["dp", "trees"],
        tagMode: "or",
        exTags: [],
        from: null,
        to: null,
        hide: true,
        page: 4,
        unsolved: "attempted_only",
      };

      const qs = serializeUrlState(state);
      const params = new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs);
      const parsed = parseUrlState(params);

      expect(parsed).toEqual(state);
    });

    it("round-trips default contest view with minimal query string", () => {
      const state = { ...DEFAULT_URL_STATE };
      const qs = serializeUrlState(state);
      const params = new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs);
      const parsed = parseUrlState(params);

      expect(parsed.view).toBe("contest");
      expect(parsed.sort).toBe("date");
      expect(parsed.dir).toBe("desc");
      expect(parsed.page).toBe(1);
      expect(parsed.status).toEqual([]);
      expect(parsed.div).toEqual([]);
      expect(parsed.rmin).toBeNull();
      expect(parsed.rmax).toBeNull();
      expect(parsed.tags).toEqual([]);
      expect(parsed.hide).toBe(false);
      expect(parsed.unsolved).toBe("both");
    });
  });

  describe("2. Malformed / Garbage URL Parameters Fallback", () => {
    it("safely falls back to defaults when given garbage parameters without throwing", () => {
      const garbageParams = new URLSearchParams(
        "view=invalid_view&sort=malicious_sort&dir=sideways&status=foo,bar,never&div=&rmin=abc&rmax=xyz&tags=&hide=not_a_bool&page=-5&unsolved=broken_mode"
      );
      const parsed = parseUrlState(garbageParams);

      expect(parsed.view).toBe("contest"); // Falls back to contest
      expect(parsed.dir).toBe("desc");    // Falls back to desc
      expect(parsed.status).toEqual(["never"]); // Filters out invalid statuses
      expect(parsed.rmin).toBeNull();     // NaN discarded
      expect(parsed.rmax).toBeNull();     // NaN discarded
      expect(parsed.hide).toBe(false);    // Invalid bool defaults to false
      expect(parsed.page).toBe(1);        // Negative page clamped to 1
      expect(parsed.unsolved).toBe("both"); // Invalid unsolved mode falls back to both
    });
  });

  describe("3. Extended Contest Sort Keys & Direction", () => {
    const mockContests: CompactContest[] = [
      {
        id: "cf:100",
        name: "Contest 100",
        date: "2026-01-01T00:00:00Z",
        div: "Div. 2",
        modes: ["L"],
        delta: 50,
        st: 2,
        sa: 2,
        tot: 4,
        problems: [
          { i: "A", r: 800, s: 3, n: "A", tags: [], sb: 1000 },
          { i: "B", r: 1200, s: 3, n: "B", tags: [], sb: 800 },
          { i: "C", r: 1600, s: 0, n: "C", tags: [], sb: 400 },
          { i: "D", r: 2000, s: 0, n: "D", tags: [], sb: 200 },
        ],
      },
      {
        id: "cf:200",
        name: "Contest 200",
        date: "2026-02-01T00:00:00Z",
        div: "Div. 1",
        modes: ["L"],
        delta: -30,
        st: 1,
        sa: 1,
        tot: 3,
        problems: [
          { i: "A", r: 1400, s: 3, n: "A", tags: [], sb: 900 },
          { i: "B", r: 1800, s: 1, n: "B", tags: [], sb: 500 },
          { i: "C", r: 2400, s: 0, n: "C", tags: [], sb: 100 },
        ],
      },
      {
        id: "cf:300",
        name: "Contest 300",
        date: "2026-03-01T00:00:00Z",
        div: "Div. 3",
        modes: ["L"],
        delta: 100,
        st: 3,
        sa: 3,
        tot: 3,
        problems: [
          { i: "A", r: 500, s: 3, n: "A", tags: [], sb: 1500 },
          { i: "B", r: 700, s: 3, n: "B", tags: [], sb: 1200 },
          { i: "C", r: 900, s: 3, n: "C", tags: [], sb: 900 },
        ], // All solved: 0 unsolved!
      },
    ];

    it("sorts by date asc and desc", () => {
      const asc = sortContestRows(mockContests, "date", "asc", "both");
      expect(asc.map((c) => c.id)).toEqual(["cf:100", "cf:200", "cf:300"]);

      const desc = sortContestRows(mockContests, "date", "desc", "both");
      expect(desc.map((c) => c.id)).toEqual(["cf:300", "cf:200", "cf:100"]);
    });

    it("sorts by division (Div. 1 before Div. 2 before Div. 3)", () => {
      const asc = sortContestRows(mockContests, "division", "asc", "both");
      expect(asc.map((c) => c.id)).toEqual(["cf:200", "cf:100", "cf:300"]);
    });

    it("sorts by ratingChange asc and desc", () => {
      const asc = sortContestRows(mockContests, "ratingChange", "asc", "both");
      expect(asc.map((c) => c.id)).toEqual(["cf:200", "cf:100", "cf:300"]);

      const desc = sortContestRows(mockContests, "ratingChange", "desc", "both");
      expect(desc.map((c) => c.id)).toEqual(["cf:300", "cf:100", "cf:200"]);
    });

    it("sorts by unsolvedCount with zero-unsolved ordered correctly", () => {
      const desc = sortContestRows(mockContests, "unsolvedCount", "desc", "both");
      // cf:100 has 2 unsolved, cf:200 has 2 unsolved, cf:300 has 0 unsolved
      expect(desc[2].id).toBe("cf:300");
    });

    it("enforces invariant: zero-unsolved contest sorts strictly last in lowestUnsolved", () => {
      const asc = sortContestRows(mockContests, "lowestUnsolved", "asc", "both");
      // cf:100 min unsolved = 1600; cf:200 min unsolved = 1800; cf:300 has 0 unsolved -> last!
      expect(asc[0].id).toBe("cf:100");
      expect(asc[1].id).toBe("cf:200");
      expect(asc[2].id).toBe("cf:300");
    });

    it("enforces invariant: zero-unsolved contest sorts strictly last in highestUnsolved", () => {
      const desc = sortContestRows(mockContests, "highestUnsolved", "desc", "both");
      // cf:200 max unsolved = 2400; cf:100 max unsolved = 2000; cf:300 has 0 unsolved -> last!
      expect(desc[0].id).toBe("cf:200");
      expect(desc[1].id).toBe("cf:100");
      expect(desc[2].id).toBe("cf:300");
    });
  });

  describe("4. Unsolved Mode Filtering", () => {
    const mixedContest: CompactContest = {
      id: "cf:500",
      name: "Mixed Round",
      date: "2026-01-01",
      div: "Div. 2",
      modes: ["L"],
      delta: 0,
      st: 1,
      sa: 1,
      tot: 3,
      problems: [
        { i: "A", r: 800, s: 3, n: "A", tags: [], sb: 1000 },  // Solved
        { i: "B", r: 1200, s: 1, n: "B", tags: [], sb: 500 }, // Attempted
        { i: "C", r: 1600, s: 0, n: "C", tags: [], sb: 200 }, // Never
      ],
    };

    it("filters to attempted only mode", () => {
      const sorted = sortContestRows([mixedContest], "lowestUnsolved", "asc", "attempted_only");
      // In attempted_only, problem C (never) is ignored; lowest unsolved is B (1200)
      expect(sorted.length).toBe(1);
    });

    it("filters to never only mode", () => {
      const sorted = sortContestRows([mixedContest], "lowestUnsolved", "asc", "never_only");
      // In never_only, problem B (attempted) is ignored; lowest unsolved is C (1600)
      expect(sorted.length).toBe(1);
    });
  });

  describe("5. Pagination Boundaries", () => {
    const items = Array.from({ length: 45 }, (_, idx) => idx + 1);

    it("paginates 20 items per page", () => {
      const p1 = paginateItems(items, 1, 20);
      expect(p1.items.length).toBe(20);
      expect(p1.items[0]).toBe(1);
      expect(p1.items[19]).toBe(20);
      expect(p1.currentPage).toBe(1);
      expect(p1.totalPages).toBe(3);
      expect(p1.totalCount).toBe(45);

      const p2 = paginateItems(items, 2, 20);
      expect(p2.items.length).toBe(20);
      expect(p2.items[0]).toBe(21);
      expect(p2.items[19]).toBe(40);

      const p3 = paginateItems(items, 3, 20);
      expect(p3.items.length).toBe(5);
      expect(p3.items[0]).toBe(41);
      expect(p3.items[4]).toBe(45);
    });

    it("handles page out of bounds safely by clamping to boundaries", () => {
      const pOver = paginateItems(items, 999, 20);
      expect(pOver.currentPage).toBe(3);
      expect(pOver.items.length).toBe(5);
      expect(pOver.totalPages).toBe(3);

      const pZero = paginateItems(items, 0, 20);
      expect(pZero.currentPage).toBe(1);
      expect(pZero.items.length).toBe(20);
    });
  });
});
