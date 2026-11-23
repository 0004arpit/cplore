import { describe, it, expect } from "vitest";
import { buildAnalyzerResponse } from "../lib/providers/codeforces/classify";
import { FoldState } from "../lib/providers/codeforces/fold";
import { NormalizedContest, NormalizedProblem } from "../lib/providers/types";

describe("buildAnalyzerResponse pure classification (spec 2.2, 19.3 & decisions)", () => {
  const contests: NormalizedContest[] = [
    {
      id: "cf:1900",
      platform: "codeforces",
      name: "Codeforces Round 900 (Div. 2)",
      type: "CF",
      division: "div2",
      phase: "FINISHED",
      start_time: "2023-09-01T14:35:00Z",
      duration_seconds: 7200,
      url: "https://codeforces.com/contest/1900",
      revision: 0,
      updated_at: "2023-09-01T16:35:00Z",
    },
    {
      id: "cf:1800",
      platform: "codeforces",
      name: "Codeforces Round 850 (Div. 2)",
      type: "CF",
      division: "div2",
      phase: "FINISHED",
      start_time: "2023-01-01T14:35:00Z",
      duration_seconds: 7200,
      url: "https://codeforces.com/contest/1800",
      revision: 0,
      updated_at: "2023-01-01T16:35:00Z",
    },
  ];

  const problems: NormalizedProblem[] = [
    {
      id: "cf:1900:A",
      platform: "codeforces",
      contest_id: "cf:1900",
      problem_index: "A",
      position: 1,
      name: "Line Trip",
      rating: 800,
      tags: ["implementation"],
      solved_count: 25000,
      contest_start: "2023-09-01T14:35:00Z",
      division: "div2",
      canonical_id: "cf:1900:A",
      url: "https://codeforces.com/contest/1900/problem/A",
      updated_at: "2023-09-01T16:35:00Z",
    },
    {
      id: "cf:1900:B1",
      platform: "codeforces",
      contest_id: "cf:1900",
      problem_index: "B1",
      position: 2,
      name: "Laura and Operations (Easy)",
      rating: 1200,
      tags: ["math"],
      solved_count: 15000,
      contest_start: "2023-09-01T14:35:00Z",
      division: "div2",
      canonical_id: "cf:1900:B1",
      url: "https://codeforces.com/contest/1900/problem/B1",
      updated_at: "2023-09-01T16:35:00Z",
    },
    {
      id: "cf:1900:B2",
      platform: "codeforces",
      contest_id: "cf:1900",
      problem_index: "B2",
      position: 2,
      name: "Laura and Operations (Hard)",
      rating: null, // unrated problem
      tags: ["math", "dp"],
      solved_count: 5000,
      contest_start: "2023-09-01T14:35:00Z",
      division: "div2",
      canonical_id: "cf:1900:B2",
      url: "https://codeforces.com/contest/1900/problem/B2",
      updated_at: "2023-09-01T16:35:00Z",
    },
    {
      id: "cf:1800:A",
      platform: "codeforces",
      contest_id: "cf:1800",
      problem_index: "A",
      position: 1,
      name: "Old Problem",
      rating: 900,
      tags: [],
      solved_count: 10000,
      contest_start: "2023-01-01T14:35:00Z",
      division: "div2",
      canonical_id: "cf:1800:A",
      url: "https://codeforces.com/contest/1800/problem/A",
      updated_at: "2023-01-01T16:35:00Z",
    },
  ];

  it("filters only attended contests", () => {
    const foldState: FoldState = {
      attended: { "cf:1900": "C" }, // only cf:1900 was attended
      stats: {
        "cf:1900:A": {
          n: 1,
          fa: 100,
          ac: 100,
          am: "C",
          at: 300,
          f: {},
        },
      },
      last_submission_id: 100,
    };

    const res = buildAnalyzerResponse(
      "tourist",
      "tourist",
      0,
      null,
      null,
      foldState,
      contests,
      problems
    );

    expect(res.contests.length).toBe(1);
    expect(res.contests[0].id).toBe("cf:1900");
    // Inside attended contest, every problem is shown
    expect(res.contests[0].problems.length).toBe(3);
  });

  it("correctly classifies statuses, modes, time-to-solve, and null ratings", () => {
    const foldState: FoldState = {
      attended: { "cf:1900": "C" },
      stats: {
        "cf:1900:A": {
          n: 1,
          fa: 100,
          ac: 100,
          am: "C",
          at: 450,
          f: {},
        },
        "cf:1900:B1": {
          n: 3,
          fa: 200,
          ac: null,
          am: null,
          at: null,
          f: { WRONG_ANSWER: 2, COMPILATION_ERROR: 1 },
        },
        // B2 is unattempted
      },
      last_submission_id: 200,
    };

    const res = buildAnalyzerResponse(
      "tourist",
      "tourist",
      5,
      null,
      null,
      foldState,
      contests,
      problems
    );

    const pA = res.contests[0].problems.find((p) => p.index === "A")!;
    expect(pA.status).toBe("solved_in_contest");
    expect(pA.mode).toBe("C");
    expect(pA.solvedAtSec).toBe(450);
    expect(pA.failed).toBe(0);

    const pB1 = res.contests[0].problems.find((p) => p.index === "B1")!;
    expect(pB1.status).toBe("attempted");
    expect(pB1.mode).toBeNull();
    expect(pB1.solvedAtSec).toBeNull();
    expect(pB1.failed).toBe(3);
    expect(pB1.attempts).toBe(3);
    expect(pB1.group).toBe("B");

    const pB2 = res.contests[0].problems.find((p) => p.index === "B2")!;
    expect(pB2.status).toBe("never");
    expect(pB2.rating).toBeNull(); // null rating preserved, no Infinity
    expect(pB2.failed).toBe(0);
    expect(pB2.group).toBe("B");
  });

  it("handles non-AC non-failure verdicts as status 'never' with attempts=s.n and failed=0 (decision 10b)", () => {
    const foldState: FoldState = {
      attended: { "cf:1900": "V" },
      stats: {
        "cf:1900:B2": {
          n: 2,
          fa: 100,
          ac: null,
          am: null,
          at: null,
          f: {}, // Only SKIPPED verdicts (no counted failures)
        },
      },
      last_submission_id: 100,
    };

    const res = buildAnalyzerResponse(
      "user",
      "user",
      0,
      null,
      null,
      foldState,
      contests,
      problems
    );

    const pB2 = res.contests[0].problems.find((p) => p.index === "B2")!;
    expect(pB2.status).toBe("never");
    expect(pB2.attempts).toBe(2);
    expect(pB2.failed).toBe(0);
  });
});

