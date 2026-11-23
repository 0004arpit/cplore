import { describe, it, expect } from "vitest";
import {
  calculatePosition,
  calculateGroup,
  isContestChanged,
  isProblemChanged,
} from "../lib/providers/codeforces/catalog";
import { NormalizedContest, NormalizedProblem } from "../lib/providers/types";

/**
 * Pure simulation of recompute_canonical_ids SQL logic:
 * first_value(id) over (partition by lower(name), contest_start order by id)
 */
function computeCanonicalIds(
  problems: Array<{ id: string; name: string; contest_start: string | null }>
): Map<string, string> {
  const groups = new Map<string, string[]>();

  for (const p of problems) {
    if (!p.contest_start) continue;
    const key = `${p.name.toLowerCase()}:::${p.contest_start}`;
    const list = groups.get(key) ?? [];
    list.push(p.id);
    groups.set(key, list);
  }

  const result = new Map<string, string>();
  for (const [, ids] of groups) {
    ids.sort();
    const canon = ids[0];
    for (const id of ids) {
      result.set(id, canon);
    }
  }

  return result;
}

describe("canonicalisation pure logic", () => {
  it("merges Div 1 and Div 2 twin problems with same lower(name) and contest_start", () => {
    const startTime = "2023-09-20T14:35:00Z";
    const problems = [
      { id: "cf:1870:A", name: "MEX Repetition", contest_start: startTime },
      { id: "cf:1871:C", name: "mex repetition", contest_start: startTime },
    ];

    const canonMap = computeCanonicalIds(problems);

    expect(canonMap.get("cf:1870:A")).toBe("cf:1870:A");
    expect(canonMap.get("cf:1871:C")).toBe("cf:1870:A");
  });

  it("does not merge problems with same name but different contest_start", () => {
    const problems = [
      { id: "cf:1000:A", name: "Watermelon", contest_start: "2020-01-01T12:00:00Z" },
      { id: "cf:2000:A", name: "Watermelon", contest_start: "2024-01-01T12:00:00Z" },
    ];

    const canonMap = computeCanonicalIds(problems);

    expect(canonMap.get("cf:1000:A")).toBe("cf:1000:A");
    expect(canonMap.get("cf:2000:A")).toBe("cf:2000:A");
  });

  it("ignores problems with null contest_start", () => {
    const problems = [
      { id: "cf:100:A", name: "Problem A", contest_start: null },
    ];

    const canonMap = computeCanonicalIds(problems);
    expect(canonMap.has("cf:100:A")).toBe(false);
  });

  it("calculates position correctly for B1, B2, and standard indices", () => {
    expect(calculatePosition("A")).toBe(1);
    expect(calculatePosition("B")).toBe(2);
    expect(calculatePosition("B1")).toBe(2);
    expect(calculatePosition("B2")).toBe(2);
    expect(calculatePosition("C")).toBe(3);
    expect(calculatePosition("C1")).toBe(3);
    expect(calculatePosition("D")).toBe(4);
    expect(calculatePosition("F2")).toBe(6);
  });

  it("calculates group label correctly for sub-version problems", () => {
    expect(calculateGroup("A")).toBe("A");
    expect(calculateGroup("B1")).toBe("B");
    expect(calculateGroup("B2")).toBe("B");
    expect(calculateGroup("C1")).toBe("C");
    expect(calculateGroup("F2")).toBe("F");
  });

  it("isContestChanged returns true on null existing or differing properties", () => {
    const base: NormalizedContest = {
      id: "cf:1000",
      platform: "codeforces",
      name: "Round 1000",
      type: "CF",
      division: "div2",
      phase: "FINISHED",
      start_time: "2024-01-01T12:00:00.000Z",
      duration_seconds: 7200,
      url: "https://codeforces.com/contest/1000",
      revision: 0,
      updated_at: "2024-01-01T12:00:00.000Z",
    };

    expect(isContestChanged(base, null)).toBe(true);
    expect(isContestChanged(base, { ...base })).toBe(false);
    expect(isContestChanged(base, { ...base, name: "Renamed" })).toBe(true);
    expect(isContestChanged(base, { ...base, phase: "BEFORE" })).toBe(true);
    expect(isContestChanged(base, { ...base, duration_seconds: 9000 })).toBe(true);
  });

  it("isProblemChanged returns true on null existing or differing properties", () => {
    const base: NormalizedProblem = {
      id: "cf:1000:A",
      platform: "codeforces",
      contest_id: "cf:1000",
      problem_index: "A",
      position: 1,
      name: "Problem A",
      rating: 800,
      tags: ["math"],
      solved_count: 500,
      contest_start: "2024-01-01T12:00:00.000Z",
      division: "div2",
      canonical_id: "cf:1000:A",
      url: "https://codeforces.com/contest/1000/problem/A",
      updated_at: "2024-01-01T12:00:00.000Z",
    };

    expect(isProblemChanged(base, null)).toBe(true);
    expect(isProblemChanged(base, { ...base })).toBe(false);
    expect(isProblemChanged(base, { ...base, solved_count: 501 })).toBe(true);
    expect(isProblemChanged(base, { ...base, rating: 900 })).toBe(true);
    expect(isProblemChanged(base, { ...base, tags: ["greedy"] })).toBe(true);
  });
});

