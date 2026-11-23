import { FoldState, ProblemStats } from "./fold";
import { calculateGroup } from "./catalog";
import { NormalizedContest, NormalizedProblem, UserProfile, UserRatingChange } from "../types";

export type ProblemStatus =
  | "solved_in_contest"
  | "upsolved"
  | "attempted"
  | "never";

export interface ResponseProblem {
  id: string;
  canonical: string;
  index: string;
  group: string;
  name: string;
  rating: number | null;
  tags: string[];
  solvedBy: number;
  status: ProblemStatus;
  mode: "C" | "O" | "V" | "P" | null;
  solvedAtSec: number | null;
  attempts: number;
  failed: number;
  fails: Record<string, number>;
  url: string;
}

export interface ResponseContest {
  id: string;
  name: string;
  division: string | null;
  start: string | null;
  modes: string[]; // ["L", "V", "O"] where C -> L
  ratingChange: number | null;
  total: number;
  solvedTotal: number;
  solvedInContest: number;
  problems: ResponseProblem[];
}

export interface AnalyzerResponse {
  handle: string;
  display: string;
  ageMinutes: number;
  profile: {
    rating: number | null;
    maxRating: number | null;
    rank: string | null;
  } | null;
  contests: ResponseContest[];
}

/**
 * Builds the compact API response shape from FoldState, contests, and problems.
 * Rules:
 * - Only attended contests are returned.
 * - Inside attended contests, every problem is returned.
 * - No contest duration field anywhere.
 * - Rating null stays null.
 */
export function buildAnalyzerResponse(
  handle: string,
  displayHandle: string,
  ageMinutes: number,
  profile: UserProfile | null,
  ratingHistory: UserRatingChange[] | null,
  foldState: FoldState,
  allContests: NormalizedContest[],
  allProblems: NormalizedProblem[]
): AnalyzerResponse {
  // Map rating change by contestId
  const ratingChangeMap = new Map<number, number>();
  if (ratingHistory) {
    for (const r of ratingHistory) {
      ratingChangeMap.set(r.contestId, r.newRating - r.oldRating);
    }
  }

  // Group problems by contest_id
  const problemsByContest = new Map<string, NormalizedProblem[]>();
  for (const p of allProblems) {
    const list = problemsByContest.get(p.contest_id) ?? [];
    list.push(p);
    problemsByContest.set(p.contest_id, list);
  }

  // Filter only attended contests
  const attendedContests: ResponseContest[] = [];

  for (const c of allContests) {
    const attendedModesStr = foldState.attended[c.id];
    if (!attendedModesStr) {
      // Practice-only or unattempted contests do not make it attended
      continue;
    }

    // Convert internal modes 'C' -> 'L', 'V' -> 'V', 'O' -> 'O'
    const modes: string[] = [];
    if (attendedModesStr.includes("C")) modes.push("L");
    if (attendedModesStr.includes("V")) modes.push("V");
    if (attendedModesStr.includes("O")) modes.push("O");

    const contestNum = parseInt(c.id.replace("cf:", ""), 10);
    const ratingChange = ratingChangeMap.has(contestNum)
      ? ratingChangeMap.get(contestNum)!
      : null;

    const contestProblems = problemsByContest.get(c.id) ?? [];

    let solvedTotal = 0;
    let solvedInContest = 0;

    const responseProblems: ResponseProblem[] = contestProblems.map((p) => {
      const s: ProblemStats | undefined = foldState.stats[p.canonical_id];
      let status: ProblemStatus = "never";
      let mode: "C" | "O" | "V" | "P" | null = null;
      let solvedAtSec: number | null = null;

      const attempts = s ? s.n : 0;
      const fails = s ? { ...s.f } : {};
      const failed = s ? Object.values(s.f).reduce((a, b) => a + b, 0) : 0;

      if (s?.ac !== null && s?.ac !== undefined) {
        mode = s.am;
        if (mode === "P") {
          status = "upsolved";
          solvedTotal += 1;
        } else if (mode === "C" || mode === "O" || mode === "V") {
          status = "solved_in_contest";
          solvedAtSec = s.at;
          solvedTotal += 1;
          solvedInContest += 1;
        }
      } else {
        if (failed > 0) {
          status = "attempted";
        } else {
          // No AC and no counted failures -> 'never'
          status = "never";
        }
      }

      return {
        id: p.id,
        canonical: p.canonical_id,
        index: p.problem_index,
        group: calculateGroup(p.problem_index),
        name: p.name,
        rating: p.rating ?? null,
        tags: p.tags,
        solvedBy: p.solved_count,
        status,
        mode,
        solvedAtSec,
        attempts,
        failed,
        fails,
        url: p.url,
      };
    });

    attendedContests.push({
      id: c.id,
      name: c.name,
      division: c.division,
      start: c.start_time,
      modes,
      ratingChange,
      total: responseProblems.length,
      solvedTotal,
      solvedInContest,
      problems: responseProblems,
    });
  }

  // Sort attended contests newest start date first by default
  attendedContests.sort((a, b) => {
    const timeA = a.start ? new Date(a.start).getTime() : 0;
    const timeB = b.start ? new Date(b.start).getTime() : 0;
    return timeB - timeA;
  });

  return {
    handle,
    display: displayHandle,
    ageMinutes,
    profile: profile
      ? {
          rating: profile.rating,
          maxRating: profile.maxRating,
          rank: profile.rank,
        }
      : null,
    contests: attendedContests,
  };
}

