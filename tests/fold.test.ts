import { describe, it, expect } from "vitest";
import {
  foldSubmissions,
  FoldState,
  RawSubmission,
  ContestLookup,
  ProblemLookup,
} from "../lib/providers/codeforces/fold";

describe("foldSubmissions pure logic", () => {
  const contestsMap = new Map<string, ContestLookup>([
    ["cf:1900", { id: "cf:1900", phase: "FINISHED", start_time: "2023-01-01T12:00:00Z" }],
    ["cf:1901", { id: "cf:1901", phase: "FINISHED", start_time: "2023-01-01T12:00:00Z" }], // twin contest
    ["cf:2000", { id: "cf:2000", phase: "CODING", start_time: "2023-06-01T12:00:00Z" }], // running contest
  ]);

  const problemsMap = new Map<string, ProblemLookup>([
    ["cf:1900:A", { id: "cf:1900:A", canonical_id: "cf:1900:A" }],
    ["cf:1900:B", { id: "cf:1900:B", canonical_id: "cf:1900:B" }],
    ["cf:1901:A", { id: "cf:1901:A", canonical_id: "cf:1900:A" }], // twin of 1900:A
    ["cf:2000:A", { id: "cf:2000:A", canonical_id: "cf:2000:A" }],
  ]);

  const emptyState: FoldState = {
    attended: {},
    stats: {},
    last_submission_id: null,
  };

  it("normal case: in-contest AC records mode C and relativeTimeSeconds", () => {
    const submissions: RawSubmission[] = [
      {
        id: 101,
        contestId: 1900,
        creationTimeSeconds: 1000,
        relativeTimeSeconds: 300,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "WRONG_ANSWER",
      },
      {
        id: 102,
        contestId: 1900,
        creationTimeSeconds: 1200,
        relativeTimeSeconds: 500,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted, full } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);

    expect(persisted.attended["cf:1900"]).toBe("C");
    expect(persisted.last_submission_id).toBe(102);

    const stat = persisted.stats["cf:1900:A"];
    expect(stat).toBeDefined();
    expect(stat.n).toBe(2);
    expect(stat.ac).toBe(1200);
    expect(stat.am).toBe("C");
    expect(stat.at).toBe(500);
    expect(stat.f["WRONG_ANSWER"]).toBe(1);
  });

  it("counts compile errors as failure before first AC", () => {
    const submissions: RawSubmission[] = [
      {
        id: 105,
        contestId: 1900,
        creationTimeSeconds: 1000,
        relativeTimeSeconds: 100,
        problem: { index: "B", name: "Problem B" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "COMPILATION_ERROR",
      },
      {
        id: 106,
        contestId: 1900,
        creationTimeSeconds: 1100,
        relativeTimeSeconds: 200,
        problem: { index: "B", name: "Problem B" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);
    const stat = persisted.stats["cf:1900:B"];
    expect(stat.f["COMPILATION_ERROR"]).toBe(1);
    expect(stat.ac).toBe(1100);
  });

  it("does not count judge-side verdicts (SKIPPED, TESTING) as failures", () => {
    const submissions: RawSubmission[] = [
      {
        id: 107,
        contestId: 1900,
        creationTimeSeconds: 1000,
        problem: { index: "B", name: "Problem B" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "SKIPPED",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);
    const stat = persisted.stats["cf:1900:B"];
    expect(stat.n).toBe(1);
    expect(Object.keys(stat.f).length).toBe(0);
  });

  it("practice-only submissions do NOT mark contest as attended", () => {
    const submissions: RawSubmission[] = [
      {
        id: 108,
        contestId: 1900,
        creationTimeSeconds: 2000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "PRACTICE", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);
    expect(persisted.attended["cf:1900"]).toBeUndefined();
    expect(persisted.stats["cf:1900:A"].am).toBe("P");
  });

  it("ignores submissions with participantType MANAGER", () => {
    const submissions: RawSubmission[] = [
      {
        id: 109,
        contestId: 1900,
        creationTimeSeconds: 1000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "MANAGER", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);
    expect(persisted.attended["cf:1900"]).toBeUndefined();
    expect(persisted.stats["cf:1900:A"]).toBeUndefined();
  });

  it("twin problem solved in another division marks canonical id solved", () => {
    const submissions: RawSubmission[] = [
      {
        id: 110,
        contestId: 1901, // Div 2 round
        creationTimeSeconds: 1000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "VIRTUAL", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);
    expect(persisted.attended["cf:1901"]).toBe("V");
    expect(persisted.attended["cf:1900"]).toBeUndefined(); // Div 1 contest not attended
    // But the shared canonical id is solved!
    expect(persisted.stats["cf:1900:A"].ac).toBe(1000);
    expect(persisted.stats["cf:1900:A"].am).toBe("V");
  });

  it("pending submissions halt persisted cursor but are folded in in-memory tail", () => {
    const submissions: RawSubmission[] = [
      {
        id: 120,
        contestId: 1900,
        creationTimeSeconds: 1000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
      {
        id: 121,
        contestId: 2000, // Running contest (phase: CODING) -> PENDING
        creationTimeSeconds: 1100,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
      {
        id: 122,
        contestId: 1900, // Newer submission
        creationTimeSeconds: 1200,
        problem: { index: "B", name: "Problem B" },
        author: { participantType: "PRACTICE", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted, full } = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);

    // Persisted cursor stopped just before submission 121
    expect(persisted.last_submission_id).toBe(120);
    expect(persisted.stats["cf:1900:A"]).toBeDefined();
    expect(persisted.stats["cf:1900:B"]).toBeUndefined();

    // Full in-memory tail includes submission 122
    expect(full.stats["cf:1900:B"]).toBeDefined();
    expect(full.stats["cf:1900:B"].ac).toBe(1200);
  });

  it("idempotency: folding the exact same submission delta twice leaves stats unchanged", () => {
    const submissions: RawSubmission[] = [
      {
        id: 130,
        contestId: 1900,
        creationTimeSeconds: 1000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "WRONG_ANSWER",
      },
      {
        id: 131,
        contestId: 1900,
        creationTimeSeconds: 1100,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const pass1 = foldSubmissions(emptyState, submissions, contestsMap, problemsMap);
    // Passing the already-processed submissions again
    const pass2 = foldSubmissions(pass1.persisted, [], contestsMap, problemsMap);

    expect(pass2.persisted.stats["cf:1900:A"].n).toBe(pass1.persisted.stats["cf:1900:A"].n);
    expect(pass2.persisted.stats["cf:1900:A"].ac).toBe(pass1.persisted.stats["cf:1900:A"].ac);
    expect(pass2.persisted.stats["cf:1900:A"].f).toEqual(pass1.persisted.stats["cf:1900:A"].f);
  });

  it("finished contest within 14 days with zero catalogued problems halts cursor as PENDING", () => {
    const recentContestMap = new Map<string, ContestLookup>([
      [
        "cf:2500",
        {
          id: "cf:2500",
          phase: "FINISHED",
          start_time: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          has_problems: false, // ZERO problems in catalog yet
        },
      ],
    ]);

    const submissions: RawSubmission[] = [
      {
        id: 140,
        contestId: 2500,
        creationTimeSeconds: 1000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, recentContestMap, problemsMap);
    // Because the contest has zero problems in catalog and started <14 days ago, it is PENDING
    expect(persisted.last_submission_id).toBeNull();
  });

  it("finished contest with catalogued problems treats unknown problem as SKIP without halting cursor", () => {
    const cataloguedContestMap = new Map<string, ContestLookup>([
      [
        "cf:2288",
        {
          id: "cf:2288",
          phase: "FINISHED",
          start_time: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          has_problems: true, // Problems (A, C) ARE in catalog
        },
      ],
      [
        "cf:2289",
        {
          id: "cf:2289",
          phase: "FINISHED",
          start_time: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
          has_problems: true,
        },
      ],
    ]);

    const customProblemsMap = new Map<string, ProblemLookup>([
      ["cf:2288:A", { id: "cf:2288:A", canonical_id: "cf:2288:A" }],
      ["cf:2289:A", { id: "cf:2289:A", canonical_id: "cf:2289:A" }],
    ]);

    const submissions: RawSubmission[] = [
      {
        id: 150,
        contestId: 2288,
        creationTimeSeconds: 1000,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
      {
        id: 151,
        contestId: 2288,
        creationTimeSeconds: 1100,
        problem: { index: "B1", name: "Problem B1" }, // NOT in problemset.problems catalog
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
      {
        id: 152,
        contestId: 2289,
        creationTimeSeconds: 1200,
        problem: { index: "A", name: "Problem A" },
        author: { participantType: "CONTESTANT", members: [{ handle: "user" }] },
        verdict: "OK",
      },
    ];

    const { persisted } = foldSubmissions(emptyState, submissions, cataloguedContestMap, customProblemsMap);
    // Uncatalogued B1 is SKIP, so cursor does NOT halt; advances to 152!
    expect(persisted.last_submission_id).toBe(152);
    expect(persisted.attended["cf:2288"]).toBe("C");
    expect(persisted.attended["cf:2289"]).toBe("C");
  });
});

