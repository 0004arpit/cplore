import { describe, it, expect } from "vitest";
import { toCompactPayload, fromCompactPayload, serializeDataIsland } from "../lib/analyzer/compact";
import { AnalyzerResponse } from "../lib/providers/codeforces/classify";

describe("Compact Payload Codec & Data Island Escaping", () => {
  const sampleResponse: AnalyzerResponse = {
    handle: "0004arpit",
    display: "0004arpit",
    ageMinutes: 3,
    profile: {
      rating: 1845,
      maxRating: 1912,
      rank: "candidate master",
    },
    contests: [
      {
        id: "cf:2289",
        name: "Codeforces Round 1085",
        start: "2026-03-15T14:35:00.000Z",
        division: "Div. 2",
        modes: ["L"],
        ratingChange: 45,
        solvedInContest: 1,
        solvedTotal: 2,
        total: 6,
        problems: [
          {
            id: "cf:2289:A",
            canonical: "cf:2289:A",
            index: "A",
            group: "A",
            name: "Problem A",
            rating: 800,
            tags: ["implementation", "math"],
            solvedBy: 12000,
            status: "solved_in_contest",
            mode: "C",
            solvedAtSec: 450,
            attempts: 1,
            failed: 0,
            fails: {},
            url: "https://codeforces.com/contest/2289/problem/A",
          },
          {
            id: "cf:2289:B1",
            canonical: "cf:2289:B1",
            index: "B1",
            group: "B",
            name: "Problem B1 (Easy)",
            rating: 1300,
            tags: ["greedy", "math"],
            solvedBy: 5400,
            status: "upsolved",
            mode: null,
            solvedAtSec: null,
            attempts: 3,
            failed: 2,
            fails: { WA: 2 },
            url: "https://codeforces.com/contest/2289/problem/B1",
          },
        ],
      },
    ],
  };

  it("converts AnalyzerResponse to compact representation with tag dictionary", () => {
    const compact = toCompactPayload(sampleResponse, 1700000000000);

    expect(compact.handle).toBe("0004arpit");
    expect(compact.contests).toHaveLength(1);
    expect(compact.contests[0].problems).toHaveLength(2);
    expect(compact.tagDict).toEqual(["implementation", "math", "greedy"]);

    const pA = compact.contests[0].problems[0];
    expect(pA.i).toBe("A");
    expect(pA.r).toBe(800);
    expect(pA.s).toBe(3); // solved_in_contest
    expect(pA.m).toBe("C");
    expect(pA.t).toBe(450);
    expect(pA.tags).toEqual([0, 1]); // indexes into tagDict
  });

  it("round-trips fromCompactPayload back to standard AnalyzerResponse", () => {
    const compact = toCompactPayload(sampleResponse);
    const restored = fromCompactPayload(compact);

    expect(restored.handle).toBe(sampleResponse.handle);
    expect(restored.display).toBe(sampleResponse.display);
    expect(restored.profile).toEqual(sampleResponse.profile);
    expect(restored.contests).toHaveLength(sampleResponse.contests.length);

    const cRestored = restored.contests[0];
    const cOriginal = sampleResponse.contests[0];
    expect(cRestored.id).toBe(cOriginal.id);
    expect(cRestored.name).toBe(cOriginal.name);
    expect(cRestored.division).toBe(cOriginal.division);

    const pRestoredA = cRestored.problems[0];
    const pOrigA = cOriginal.problems[0];
    expect(pRestoredA.id).toBe(pOrigA.id);
    expect(pRestoredA.index).toBe(pOrigA.index);
    expect(pRestoredA.group).toBe(pOrigA.group);
    expect(pRestoredA.rating).toBe(pOrigA.rating);
    expect(pRestoredA.tags).toEqual(pOrigA.tags);
    expect(pRestoredA.url).toBe(pOrigA.url);
    expect(pRestoredA.status).toBe(pOrigA.status);

    const pRestoredB = cRestored.problems[1];
    const pOrigB = cOriginal.problems[1];
    expect(pRestoredB.status).toBe("upsolved");
    expect(pRestoredB.failed).toBe(2);
    expect(pRestoredB.fails).toEqual({ WA: 2 });
  });

  it("safely escapes HTML injection characters in JSON data island", () => {
    const dangerousObj = {
      title: "</script><script>alert('xss')</script>",
      specialChars: "\u2028line\u2029paragraph",
    };

    const serialized = serializeDataIsland(dangerousObj);
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script>");
    expect(serialized).toContain("\\u2028");
    expect(serialized).toContain("\\u2029");
  });
});
