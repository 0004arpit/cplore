import { describe, it, expect } from "vitest";
import {
  compareProblemIndices,
  groupProblemsBySubversion,
  computeContestUnsolvedKeys,
  getDivisionOrder,
  sortContestRows,
} from "../lib/analyzer/contest-boxes";
import { CompactContest, CompactProblem } from "../lib/analyzer/compact";

describe("Contest Boxes Pure Functions ( & A6)", () => {
  describe("compareProblemIndices", () => {
    it("orders standard problem indices naturally: A < B1 < B2 < C < D1 < D2 < E", () => {
      const indices = ["E", "D2", "B1", "A", "C", "B2", "D1"];
      indices.sort((a, b) => compareProblemIndices(a, b));
      expect(indices).toEqual(["A", "B1", "B2", "C", "D1", "D2", "E"]);
    });

    it("falls back to catalogue position for irregular indices", () => {
      expect(compareProblemIndices("0", "Q1", 1, 2)).toBeLessThan(0);
      expect(compareProblemIndices("Q1", "0", 2, 1)).toBeGreaterThan(0);
    });

    it("is strictly transitive across a mixed list of indices", () => {
      const items = [
        { idx: "A", pos: 1, name: "Alpha" },
        { idx: "B1", pos: 2, name: "Beta 1" },
        { idx: "B2", pos: 3, name: "Beta 2" },
        { idx: "C", pos: 4, name: "Gamma" },
        { idx: "0", pos: 5, name: "Zero" },
        { idx: "Q1", pos: 6, name: "Question 1" },
        { idx: "ProblemX", pos: 7, name: "Special X" },
      ];

      const sorted = [...items].sort((a, b) =>
        compareProblemIndices(a.idx, b.idx, a.pos, b.pos, a.name, b.name)
      );

      // Verify transitivity: for all i < j < k, sorted[i] <= sorted[j] <= sorted[k]
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const cmpIJ = compareProblemIndices(
            sorted[i].idx,
            sorted[j].idx,
            sorted[i].pos,
            sorted[j].pos,
            sorted[i].name,
            sorted[j].name
          );
          expect(cmpIJ).toBeLessThanOrEqual(0);

          for (let k = j + 1; k < sorted.length; k++) {
            const cmpIK = compareProblemIndices(
              sorted[i].idx,
              sorted[k].idx,
              sorted[i].pos,
              sorted[k].pos,
              sorted[i].name,
              sorted[k].name
            );
            expect(cmpIK).toBeLessThanOrEqual(0);
          }
        }
      }
    });
  });

  describe("groupProblemsBySubversion", () => {
    it("groups adjacent subversion problems sharing the same letter base", () => {
      const problems: CompactProblem[] = [
        { i: "A", r: 800, s: 3, n: "A", tags: [], sb: 100 },
        { i: "B1", r: 1200, s: 2, n: "B1", tags: [], sb: 80 },
        { i: "B2", r: 1500, s: 1, n: "B2", tags: [], sb: 40 },
        { i: "C", r: 1800, s: 0, n: "C", tags: [], sb: 20 },
      ];

      const groups = groupProblemsBySubversion(problems);
      expect(groups).toHaveLength(3);
      expect(groups[0].baseLetter).toBe("A");
      expect(groups[0].isSubversion).toBe(false);
      expect(groups[0].problems).toHaveLength(1);

      expect(groups[1].baseLetter).toBe("B");
      expect(groups[1].isSubversion).toBe(true);
      expect(groups[1].problems).toHaveLength(2);
      expect(groups[1].problems[0].i).toBe("B1");
      expect(groups[1].problems[1].i).toBe("B2");

      expect(groups[2].baseLetter).toBe("C");
      expect(groups[2].isSubversion).toBe(false);
      expect(groups[2].problems).toHaveLength(1);
    });
  });

  describe("computeContestUnsolvedKeys & Unrated Invariants (A6)", () => {
    const makeProblem = (i: string, r: number | null, s: 0 | 1 | 2 | 3): CompactProblem => ({
      i,
      r,
      s,
      n: `Problem ${i}`,
      tags: [],
      sb: 100,
    });

    it("evaluates unrated problems as +Infinity and counts unsolved correctly", () => {
      const contest: CompactContest = {
        id: "cf:100",
        name: "Test Contest",
        date: "2026-01-01",
        div: "Div. 2",
        modes: ["L"],
        delta: 10,
        st: 1,
        sa: 1,
        tot: 3,
        problems: [
          makeProblem("A", 800, 3), // Solved
          makeProblem("B", 1400, 1), // Attempted (unsolved)
          makeProblem("C", null, 0), // Never (unrated unsolved -> +Infinity)
        ],
      };

      const keysBoth = computeContestUnsolvedKeys(contest, "both");
      expect(keysBoth.unsolvedCount).toBe(2);
      expect(keysBoth.lowKey).toBe(1400);
      expect(keysBoth.highKey).toBe(Infinity);

      const keysAttempted = computeContestUnsolvedKeys(contest, "attempted_only");
      expect(keysAttempted.unsolvedCount).toBe(1);
      expect(keysAttempted.lowKey).toBe(1400);
      expect(keysAttempted.highKey).toBe(1400);

      const keysNever = computeContestUnsolvedKeys(contest, "never_only");
      expect(keysNever.unsolvedCount).toBe(1);
      expect(keysNever.lowKey).toBe(Infinity);
      expect(keysNever.highKey).toBe(Infinity);
    });

    it("yields lowKey: Infinity, highKey: Infinity, unsolvedCount: 0 for all-solved contest", () => {
      const contest: CompactContest = {
        id: "cf:101",
        name: "All Solved",
        date: "2026-01-02",
        div: "Div. 2",
        modes: ["L"],
        delta: 50,
        st: 2,
        sa: 2,
        tot: 2,
        problems: [
          makeProblem("A", 800, 3),
          makeProblem("B", 1200, 2),
        ],
      };

      const keys = computeContestUnsolvedKeys(contest, "both");
      expect(keys.unsolvedCount).toBe(0);
      expect(keys.lowKey).toBe(Infinity);
      expect(keys.highKey).toBe(Infinity);
    });
  });

  describe("sortContestRows sorting and tie-breaking invariants ( / A6)", () => {
    const makeContest = (
      id: string,
      date: string,
      div: string,
      delta: number | null,
      problems: CompactProblem[]
    ): CompactContest => ({
      id,
      name: `Round ${id}`,
      date,
      div,
      modes: ["L"],
      delta,
      st: problems.filter((p) => p.s === 3).length,
      sa: problems.filter((p) => p.s === 2 || p.s === 3).length,
      tot: problems.length,
      problems,
    });

    const pA_solved: CompactProblem = { i: "A", r: 800, s: 3, n: "A", tags: [], sb: 100 };
    const pB_rated1200_unsolved: CompactProblem = { i: "B", r: 1200, s: 0, n: "B", tags: [], sb: 80 };
    const pC_rated2400_unsolved: CompactProblem = { i: "C", r: 2400, s: 0, n: "C", tags: [], sb: 40 };
    const pD_unrated_unsolved: CompactProblem = { i: "D", r: null, s: 0, n: "D", tags: [], sb: 10 };

    // Contest 1: Easy unsolved (lowKey: 1200, highKey: 1200)
    const c1 = makeContest("cf:1", "2026-01-01", "Div. 2", 20, [pA_solved, pB_rated1200_unsolved]);
    // Contest 2: Hard unsolved (lowKey: 2400, highKey: 2400)
    const c2 = makeContest("cf:2", "2026-01-02", "Div. 1", 30, [pA_solved, pC_rated2400_unsolved]);
    // Contest 3: Unrated unsolved only (lowKey: Infinity, highKey: Infinity, unsolvedCount: 1)
    const c3 = makeContest("cf:3", "2026-01-03", "Educational", 40, [pA_solved, pD_unrated_unsolved]);
    // Contest 4: All solved (unsolvedCount: 0)
    const c4_allSolved = makeContest("cf:4", "2026-01-04", "Div. 3", 50, [pA_solved]);

    it("zero-unsolved contests sort strictly LAST in BOTH directions for lowestUnsolved", () => {
      const asc = sortContestRows([c4_allSolved, c2, c1], "lowestUnsolved", "asc");
      expect(asc[asc.length - 1].id).toBe(c4_allSolved.id);

      const desc = sortContestRows([c4_allSolved, c2, c1], "lowestUnsolved", "desc");
      expect(desc[desc.length - 1].id).toBe(c4_allSolved.id);
    });

    it("zero-unsolved contests sort strictly LAST in BOTH directions for highestUnsolved", () => {
      const asc = sortContestRows([c4_allSolved, c2, c1], "highestUnsolved", "asc");
      expect(asc[asc.length - 1].id).toBe(c4_allSolved.id);

      const desc = sortContestRows([c4_allSolved, c2, c1], "highestUnsolved", "desc");
      expect(desc[desc.length - 1].id).toBe(c4_allSolved.id);
    });

    it("for 'highest unsolved, descending', unrated-only contest comes FIRST (+Infinity)", () => {
      const sorted = sortContestRows([c1, c2, c3], "highestUnsolved", "desc");
      // c3 has highKey = Infinity, c2 has 2400, c1 has 1200
      expect(sorted[0].id).toBe(c3.id);
      expect(sorted[1].id).toBe(c2.id);
      expect(sorted[2].id).toBe(c1.id);
    });

    it("for 'lowest unsolved, ascending', unrated-only contest comes AFTER rated ones", () => {
      const sorted = sortContestRows([c3, c2, c1], "lowestUnsolved", "asc");
      // c1 has 1200, c2 has 2400, c3 has lowKey = Infinity
      expect(sorted[0].id).toBe(c1.id);
      expect(sorted[1].id).toBe(c2.id);
      expect(sorted[2].id).toBe(c3.id);
    });

    it("sorts by canonical division order (div1 < div1_2 < div2 < div3 < div4 < edu)", () => {
      const divContests = [
        makeContest("cf:edu", "2026-01-01", "Educational Codeforces Round", 0, []),
        makeContest("cf:d2", "2026-01-02", "Codeforces Round Div. 2", 0, []),
        makeContest("cf:d1", "2026-01-03", "Codeforces Round Div. 1", 0, []),
      ];

      const sorted = sortContestRows(divContests, "division", "asc");
      expect(sorted.map((c) => c.id)).toEqual(["cf:d1", "cf:d2", "cf:edu"]);
    });

    it("sorts by date newest first by default in desc", () => {
      const list = [
        makeContest("cf:old", "2025-01-01", "Div. 2", 0, []),
        makeContest("cf:new", "2026-01-01", "Div. 2", 0, []),
      ];

      const sorted = sortContestRows(list, "date", "desc");
      expect(sorted[0].id).toBe("cf:new");
      expect(sorted[1].id).toBe("cf:old");
    });
  });
});

