import { describe, it, expect } from "vitest";
import type { ProblemStats } from "../lib/providers/codeforces/fold";
import {
  buildSolvedMapFromStats,
  selectItemsSolvedOnSetDate,
  buildUserProblemStatsRows,
  diffUserProblemStatsRows,
} from "../lib/sheets/solves";

// 2026-11-30 12:00 local time in Asia/Kolkata (UTC+05:30) = 06:30 UTC
const LOCAL_NOON_KOLKATA_SEC = Date.UTC(2026, 10, 30, 6, 30, 0) / 1000;

function stat(partial: Partial<ProblemStats>): ProblemStats {
  return { n: 1, fa: LOCAL_NOON_KOLKATA_SEC, ac: null, am: null, at: null, f: {}, ...partial };
}

describe("daily-set solve verification", () => {
  it("a practice (mode P) AC at local noon on set_date marks the item solved", () => {
    const stats = {
      "cf:1900:A": stat({ ac: LOCAL_NOON_KOLKATA_SEC, am: "P" }),
    };
    const solvedMap = buildSolvedMapFromStats(stats);
    const items = [{ id: 7, canonical_id: "cf:1900:A", solved_at: null }];

    const result = selectItemsSolvedOnSetDate(items, solvedMap, "2026-11-30", "Asia/Kolkata");

    expect(result).toEqual([{ id: 7, solvedAtIso: "2026-11-30T06:30:00.000Z" }]);
  });

  it("uses the epoch first-AC time, not relative contest seconds, for contest solves", () => {
    const stats = {
      "cf:1900:B": stat({ ac: LOCAL_NOON_KOLKATA_SEC, am: "C", at: 1834 }),
    };
    const solvedMap = buildSolvedMapFromStats(stats);
    expect(solvedMap.get("cf:1900:B")).toBe(LOCAL_NOON_KOLKATA_SEC);
    const result = selectItemsSolvedOnSetDate(
      [{ id: 1, canonical_id: "cf:1900:B", solved_at: null }],
      solvedMap,
      "2026-11-30",
      "Asia/Kolkata"
    );
    expect(result).toHaveLength(1);
  });

  it("does not mark an AC from the previous local day, unsolved problems, or already-solved items", () => {
    const previousDaySec = Date.UTC(2026, 10, 29, 18, 0, 0) / 1000; // 23:30 on Nov 29 in Kolkata
    const stats = {
      "cf:1:A": stat({ ac: previousDaySec, am: "P" }),
      "cf:1:B": stat({ ac: null, f: { WRONG_ANSWER: 2 } }),
      "cf:1:C": stat({ ac: LOCAL_NOON_KOLKATA_SEC, am: "P" }),
    };
    const solvedMap = buildSolvedMapFromStats(stats);
    expect(solvedMap.has("cf:1:B")).toBe(false);

    const result = selectItemsSolvedOnSetDate(
      [
        { id: 1, canonical_id: "cf:1:A", solved_at: null },
        { id: 2, canonical_id: "cf:1:B", solved_at: null },
        { id: 3, canonical_id: "cf:1:C", solved_at: "2026-11-30T06:30:00.000Z" },
      ],
      solvedMap,
      "2026-11-30",
      "Asia/Kolkata"
    );
    expect(result).toEqual([]);
  });
});

describe("user_problem_stats rows", () => {
  const stats = {
    "cf:1900:A": stat({ n: 3, ac: LOCAL_NOON_KOLKATA_SEC, am: "C", at: 1834, f: { WRONG_ANSWER: 2 } }),
    "cf:1900:B": stat({ n: 1, ac: null, f: { COMPILATION_ERROR: 1 } }),
    "cf:1901:C": stat({ n: 1, ac: LOCAL_NOON_KOLKATA_SEC, am: "P", at: null }),
  };

  it("maps fold stats to the 0003 user_problem_stats columns", () => {
    const rows = buildUserProblemStatsRows("u1", "codeforces", stats);
    expect(rows).toContainEqual({
      user_id: "u1",
      platform: "codeforces",
      problem_id: "cf:1900:A",
      first_attempt_at: "2026-11-30T06:30:00.000Z",
      first_ac_at: "2026-11-30T06:30:00.000Z",
      attempts: 3,
      fail_counts: { WRONG_ANSWER: 2 },
      first_ac_mode: "C",
      first_ac_seconds: 1834,
    });
    const unsolved = rows.find((r) => r.problem_id === "cf:1900:B");
    expect(unsolved?.first_ac_at).toBeNull();
    expect(unsolved?.first_ac_mode).toBeNull();
    const practice = rows.find((r) => r.problem_id === "cf:1901:C");
    expect(practice?.first_ac_mode).toBe("P");
    expect(practice?.first_ac_seconds).toBeNull();
  });

  it("diff writes only new or changed rows (incremental refresh)", () => {
    const rows = buildUserProblemStatsRows("u1", "codeforces", stats);
    const stored = rows.map(({ user_id: _u, platform: _p, ...rest }) => ({
      ...rest,
      // Postgres returns timestamptz with an explicit offset; must compare as instants
      first_attempt_at: rest.first_attempt_at?.replace(".000Z", "+00:00") ?? null,
      first_ac_at: rest.first_ac_at?.replace(".000Z", "+00:00") ?? null,
    }));
    expect(diffUserProblemStatsRows(rows, stored)).toEqual([]);

    const changedStats = { ...stats, "cf:1900:B": stat({ n: 2, ac: LOCAL_NOON_KOLKATA_SEC, am: "P", f: { COMPILATION_ERROR: 1 } }) };
    const next = buildUserProblemStatsRows("u1", "codeforces", changedStats);
    const diff = diffUserProblemStatsRows(next, stored);
    expect(diff.map((r) => r.problem_id)).toEqual(["cf:1900:B"]);

    expect(diffUserProblemStatsRows(next, []).length).toBe(3);
  });
});
