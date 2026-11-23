import { countsAsFailure } from "./verdicts";
import { ParticipantType, SubmissionVerdict } from "../types";

export interface RawAuthor {
  contestId?: number;
  members: Array<{ handle: string }>;
  participantType: ParticipantType;
  ghost?: boolean;
  room?: number;
  startTimeSeconds?: number;
}

export interface RawProblemRef {
  contestId?: number;
  problemsetName?: string;
  index: string;
  name: string;
  type?: string;
  points?: number;
  rating?: number;
  tags?: string[];
}

export interface RawSubmission {
  id: number;
  contestId?: number;
  creationTimeSeconds: number;
  relativeTimeSeconds?: number;
  problem: RawProblemRef;
  author: RawAuthor;
  programmingLanguage?: string;
  verdict?: SubmissionVerdict | string;
  testset?: string;
  passedTestCount?: number;
  timeConsumedMillis?: number;
  memoryConsumedBytes?: number;
}

export type SubmissionCategory = "FOLDABLE" | "PENDING" | "SKIP";

export interface ProblemLookup {
  id: string; // 'cf:1900:B1'
  canonical_id: string;
}

export interface ContestLookup {
  id: string; // 'cf:1900'
  phase: string;
  start_time: string | null;
  has_problems?: boolean;
}

export interface ProblemStats {
  n: number; // total submissions for this canonical problem
  fa: number; // creationTimeSeconds of first attempt
  ac: number | null; // creationTimeSeconds of first accepted attempt
  am: "C" | "O" | "V" | "P" | null; // mode of first AC
  at: number | null; // relativeTimeSeconds of first AC (only if mode in C, O, V)
  f: Record<string, number>; // counts of failures strictly before first AC
}

export interface FoldState {
  attended: Record<string, string>; // contestId ('cf:1900') -> string of modes 'C','O','V'
  stats: Record<string, ProblemStats>; // canonical_id -> ProblemStats
  last_submission_id: number | null; // cursor of persisted prefix
}

/**
 * Classifies a submission:
 * - FOLDABLE: contest is in table with phase FINISHED, problem is in problems table, and verdict is final.
 * - PENDING: verdict TESTING or missing; OR contest phase is not FINISHED; OR contest finished within last 14 days but problems not in catalogue.
 * - SKIP: no contestId, gym, acmsguru, or unknown contest/problem.
 */
export function classifySubmission(
  sub: RawSubmission,
  contestsMap: Map<string, ContestLookup>,
  problemsMap: Map<string, ProblemLookup>,
  nowMs = Date.now()
): SubmissionCategory {
  if (!sub.contestId || !sub.problem?.index) {
    return "SKIP";
  }

  const contestKey = `cf:${sub.contestId}`;
  const contest = contestsMap.get(contestKey);

  // If contest is not in our database:
  if (!contest) {
    // Missing contest (e.g. gym, acmsguru, uncatalogued old contest) -> SKIP
    return "SKIP";
  }

  // Verdict check
  const verdict = sub.verdict;
  if (!verdict || verdict === "TESTING") {
    return "PENDING";
  }

  // Contest phase check
  if (contest.phase !== "FINISHED") {
    return "PENDING";
  }

  // Problem existence check
  const problemKey = `cf:${sub.contestId}:${sub.problem.index}`;
  const problem = problemsMap.get(problemKey);
  if (!problem) {
    if (contest.start_time && !contest.has_problems) {
      const contestStartMs = new Date(contest.start_time).getTime();
      const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
      if (nowMs - contestStartMs < FOURTEEN_DAYS_MS) {
        return "PENDING";
      }
    }
    return "SKIP";
  }

  return "FOLDABLE";
}

/**
 * Deep clones a FoldState.
 */
export function cloneFoldState(state: FoldState): FoldState {
  const clonedStats: Record<string, ProblemStats> = {};
  for (const [k, v] of Object.entries(state.stats)) {
    clonedStats[k] = {
      n: v.n,
      fa: v.fa,
      ac: v.ac,
      am: v.am,
      at: v.at,
      f: { ...v.f },
    };
  }

  return {
    attended: { ...state.attended },
    stats: clonedStats,
    last_submission_id: state.last_submission_id,
  };
}

/**
 * Folds raw submissions into FoldState.
 * Follows spec 7.3, 7.4, 7.5.
 */
export function foldSubmissions(
  initialState: FoldState,
  submissions: RawSubmission[],
  contestsMap: Map<string, ContestLookup>,
  problemsMap: Map<string, ProblemLookup>,
  nowMs = Date.now()
): { persisted: FoldState; full: FoldState } {
  // Sort submissions oldest first by ID
  const sorted = [...submissions].sort((a, b) => a.id - b.id);

  // Filter out MANAGER submissions
  const nonManager = sorted.filter((s) => s.author.participantType !== "MANAGER");

  // Classify each submission
  const classified = nonManager.map((sub) => ({
    sub,
    category: classifySubmission(sub, contestsMap, problemsMap, nowMs),
  }));

  // Identify index of first PENDING submission
  const firstPendingIdx = classified.findIndex((item) => item.category === "PENDING");
  const prefixCutoff = firstPendingIdx === -1 ? classified.length : firstPendingIdx;

  const persisted = cloneFoldState(initialState);

  // Process contiguous persisted prefix
  for (let i = 0; i < prefixCutoff; i++) {
    const { sub, category } = classified[i];
    if (category === "FOLDABLE") {
      applySubmissionToState(persisted, sub, problemsMap);
    }
    persisted.last_submission_id = sub.id;
  }

  // Full state includes in-memory fold of newer foldable submissions
  const full = cloneFoldState(persisted);
  for (let i = prefixCutoff; i < classified.length; i++) {
    const { sub, category } = classified[i];
    if (category === "FOLDABLE") {
      applySubmissionToState(full, sub, problemsMap);
    }
    // Newer foldable submissions in tail are NEVER persisted to last_submission_id
  }

  return { persisted, full };
}

function applySubmissionToState(
  state: FoldState,
  sub: RawSubmission,
  problemsMap: Map<string, ProblemLookup>
): void {
  const contestKey = `cf:${sub.contestId}`;
  const problemKey = `cf:${sub.contestId}:${sub.problem.index}`;
  const problem = problemsMap.get(problemKey);
  if (!problem) return;

  const k = problem.canonical_id;
  const pType = sub.author.participantType;

  let mode: "C" | "O" | "V" | "P" = "P";
  if (pType === "CONTESTANT") mode = "C";
  else if (pType === "OUT_OF_COMPETITION") mode = "O";
  else if (pType === "VIRTUAL") mode = "V";
  else mode = "P";

  // Attended contest rule: mode in C, O, V marks that contest attended
  if (mode === "C" || mode === "O" || mode === "V") {
    const existing = state.attended[contestKey] ?? "";
    if (!existing.includes(mode)) {
      state.attended[contestKey] = existing + mode;
    }
  }

  // Problem stats
  const s: ProblemStats = state.stats[k] ?? {
    n: 0,
    fa: sub.creationTimeSeconds,
    ac: null,
    am: null,
    at: null,
    f: {},
  };

  s.n += 1;

  if (s.ac === null) {
    if (sub.verdict === "OK") {
      s.ac = sub.creationTimeSeconds;
      s.am = mode;
      if (mode === "C" || mode === "O" || mode === "V") {
        s.at = sub.relativeTimeSeconds ?? null;
      }
    } else if (countsAsFailure(sub.verdict)) {
      const v = String(sub.verdict);
      s.f[v] = (s.f[v] || 0) + 1;
    }
  }

  state.stats[k] = s;
}

