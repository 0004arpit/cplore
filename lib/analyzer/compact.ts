import { AnalyzerResponse, ResponseProblem, ResponseContest, ProblemStatus } from "@/lib/providers/codeforces/classify";

export interface CompactProblem {
  i: string;             // Index e.g. "A", "B1"
  r: number | null;      // Rating
  s: 0 | 1 | 2 | 3;      // Status code: 0=never, 1=attempted, 2=upsolved, 3=solved_in_contest
  m?: "C" | "O" | "V" | "P"; // Participation mode
  t?: number;            // Time to solve in seconds
  f?: number;            // Counted failures
  a?: number;            // Total attempts
  fb?: Record<string, number>; // Failure breakdown (omitted if empty)
  n: string;             // Name
  tags: number[];        // Tag dictionary indexes
  sb: number;            // Solved by community count
}

export interface CompactContest {
  id: string;            // e.g. "cf:2289"
  name: string;          // e.g. "Codeforces Round 1085"
  date: string | null;   // ISO date or null
  div: string | null;    // Division or null
  modes: string[];       // Participation modes e.g. ["L", "V", "O"]
  delta: number | null;  // Rating change
  st: number;            // Solved in participation
  sa: number;            // Solved all total (including upsolve)
  tot: number;           // Total problems
  problems: CompactProblem[]; // Only existing problems in contest order
}

export interface CompactRatingPoint {
  cId: number;       // Contest ID e.g. 1900
  name: string;      // Contest name
  time: number;      // ratingUpdateTimeSeconds
  oldR: number;      // oldRating
  newR: number;      // newRating
}

export interface CompactAnalyzerPayload {
  handle: string;
  displayHandle: string;
  rank: string | null;
  rating: number | null;
  maxRank?: string | null;
  maxRating: number | null;
  ageMinutes: number;
  serverFetchedAt: number;
  tagDict: string[];
  contests: CompactContest[];
  phase2Status?: "warm" | "pending" | "loaded" | "failed";
  ratingHistory?: CompactRatingPoint[];
  activity?: Record<string, number>;    // YYYY-MM-DD (UTC) -> activity count
  verdictCounts?: Record<string, number>; // Aggregated verdict breakdown
}

export interface Phase2Profile {
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
  maxRank: string | null;
}

export interface Phase2Payload {
  profile: Phase2Profile;
  ratingChanges: Record<string, number>; // contestId e.g. "cf:1900" -> delta
  ratingHistory?: CompactRatingPoint[];
}

export type Phase2Result =
  | { success: true; data: Phase2Payload }
  | { success: false; error: string; message: string };

/**
 * Pure function to merge Phase 2 rating data into an existing CompactAnalyzerPayload.
 * Idempotent: merging multiple times preserves identical output.
 * Does not mutate the input payload.
 * Null/undefined fields in phase2 do not overwrite existing valid fields.
 */
export function mergePhase2IntoCompact(
  compact: CompactAnalyzerPayload,
  phase2: Phase2Payload
): CompactAnalyzerPayload {
  if (!phase2 || typeof phase2 !== "object" || !phase2.profile) {
    return compact;
  }

  const ratingChanges = phase2.ratingChanges || {};

  return {
    ...compact,
    rating: phase2.profile.rating !== undefined ? phase2.profile.rating : compact.rating,
    maxRating: phase2.profile.maxRating !== undefined ? phase2.profile.maxRating : compact.maxRating,
    rank: phase2.profile.rank !== undefined ? phase2.profile.rank : compact.rank,
    maxRank: phase2.profile.maxRank !== undefined ? phase2.profile.maxRank : compact.maxRank,
    ratingHistory: phase2.ratingHistory !== undefined ? phase2.ratingHistory : compact.ratingHistory,
    phase2Status: "loaded",
    contests: compact.contests.map((c) => {
      const delta = ratingChanges[c.id];
      return {
        ...c,
        delta: delta !== undefined ? delta : c.delta,
      };
    }),
  };
}

const STATUS_MAP_TO_NUM: Record<ProblemStatus, 0 | 1 | 2 | 3> = {
  never: 0,
  attempted: 1,
  upsolved: 2,
  solved_in_contest: 3,
};

const STATUS_NUM_TO_STR: Record<0 | 1 | 2 | 3, ProblemStatus> = {
  0: "never",
  1: "attempted",
  2: "upsolved",
  3: "solved_in_contest",
};

/**
 * Converts verbose AnalyzerResponse to CompactAnalyzerPayload.
 * Builds a shared tag dictionary and strips all redundant/derivable fields.
 */
export function toCompactPayload(
  data: AnalyzerResponse,
  serverFetchedAt: number = Date.now() - (data.ageMinutes || 0) * 60_000
): CompactAnalyzerPayload {
  const tagMap = new Map<string, number>();
  const tagDict: string[] = [];

  function getTagIndex(t: string): number {
    let idx = tagMap.get(t);
    if (idx === undefined) {
      idx = tagDict.length;
      tagMap.set(t, idx);
      tagDict.push(t);
    }
    return idx;
  }

  const compactContests: CompactContest[] = data.contests.map((c) => {
    const compactProblems: CompactProblem[] = c.problems.map((p) => {
      const tagIndices = (p.tags || []).map(getTagIndex);
      const cp: CompactProblem = {
        i: p.index,
        r: p.rating,
        s: STATUS_MAP_TO_NUM[p.status],
        n: p.name,
        tags: tagIndices,
        sb: p.solvedBy,
      };

      if (p.mode) cp.m = p.mode;
      if (p.solvedAtSec !== null && p.solvedAtSec !== undefined) cp.t = p.solvedAtSec;
      if (p.failed > 0) cp.f = p.failed;
      if (p.attempts > 0) cp.a = p.attempts;
      if (p.fails && Object.keys(p.fails).length > 0) cp.fb = p.fails;

      return cp;
    });

    return {
      id: c.id,
      name: c.name,
      date: c.start,
      div: c.division,
      modes: c.modes,
      delta: c.ratingChange,
      st: c.solvedInContest,
      sa: c.solvedTotal,
      tot: c.total,
      problems: compactProblems,
    };
  });

  return {
    handle: data.handle,
    displayHandle: data.display,
    rank: data.profile?.rank ?? null,
    rating: data.profile?.rating ?? null,
    maxRating: data.profile?.maxRating ?? null,
    ageMinutes: data.ageMinutes,
    serverFetchedAt,
    tagDict,
    contests: compactContests,
  };
}

/**
 * Reconstructs standard AnalyzerResponse from CompactAnalyzerPayload.
 */
export function fromCompactPayload(compact: CompactAnalyzerPayload): AnalyzerResponse {
  const reconstructedContests: ResponseContest[] = compact.contests.map((c) => {
    // Derive contestId number e.g. "cf:2289" -> "2289"
    const cfContestNum = c.id.replace(/^cf:/, "");

    const problems: ResponseProblem[] = c.problems.map((p) => {
      const tags = (p.tags || []).map((idx) => compact.tagDict[idx] || "");
      const fullId = `${c.id}:${p.i}`;
      const url = `https://codeforces.com/contest/${cfContestNum}/problem/${encodeURIComponent(p.i)}`;

      return {
        id: fullId,
        canonical: fullId,
        index: p.i,
        group: p.i.replace(/\d+$/, ""),
        name: p.n,
        rating: p.r,
        tags,
        solvedBy: p.sb,
        status: STATUS_NUM_TO_STR[p.s],
        mode: p.m ?? null,
        solvedAtSec: p.t ?? null,
        attempts: p.a ?? 0,
        failed: p.f ?? 0,
        fails: p.fb ?? {},
        url,
      };
    });

    return {
      id: c.id,
      name: c.name,
      start: c.date,
      division: c.div,
      modes: c.modes,
      ratingChange: c.delta,
      solvedInContest: c.st,
      solvedTotal: c.sa,
      total: c.tot,
      problems,
    };
  });

  return {
    handle: compact.handle,
    display: compact.displayHandle,
    ageMinutes: compact.ageMinutes,
    profile: {
      rating: compact.rating,
      maxRating: compact.maxRating,
      rank: compact.rank,
    },
    contests: reconstructedContests,
  };
}

/**
 * Serializes object to safely embedded JSON inside an HTML <script> data island.
 * Strictly escapes '<', U+2028 (LINE SEPARATOR) and U+2029 (PARAGRAPH SEPARATOR).
 */
export function serializeDataIsland(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
