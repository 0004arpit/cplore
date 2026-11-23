/**
 * Platform-neutral Normalized Types & Provider Interface
 */

export type Platform = "codeforces" | "atcoder" | "leetcode" | "codechef";

export type Division =
  | "div1"
  | "div1_2"
  | "div2"
  | "div3"
  | "div4"
  | "edu"
  | "global"
  | "codeton"
  | "kotlin"
  | "april_fools"
  | "other";

export type ContestPhase =
  | "BEFORE"
  | "CODING"
  | "PENDING_SYSTEM_TEST"
  | "SYSTEM_TEST"
  | "FINISHED";

export interface NormalizedContest {
  id: string; // e.g. 'cf:1900'
  platform: Platform;
  name: string;
  type: string | null;
  division: Division;
  phase: ContestPhase;
  start_time: string | null; // ISO string UTC
  duration_seconds: number | null;
  url: string;
  revision: number;
  updated_at: string;
}

export interface NormalizedProblem {
  id: string; // e.g. 'cf:1900:B1'
  platform: Platform;
  contest_id: string;
  problem_index: string;
  position: number; // 1=A, 2=B, 3=C... (B1/B2 share position 2)
  name: string;
  rating: number | null;
  tags: string[];
  solved_count: number;
  contest_start: string | null;
  division: Division | null;
  canonical_id: string;
  url: string;
  updated_at: string;
}

export type ParticipantType =
  | "CONTESTANT"
  | "PRACTICE"
  | "VIRTUAL"
  | "MANAGER"
  | "OUT_OF_COMPETITION";

export type SubmissionVerdict =
  | "FAILED"
  | "OK"
  | "PARTIAL"
  | "COMPILATION_ERROR"
  | "RUNTIME_ERROR"
  | "WRONG_ANSWER"
  | "PRESENTATION_ERROR"
  | "TIME_LIMIT_EXCEEDED"
  | "MEMORY_LIMIT_EXCEEDED"
  | "IDLENESS_LIMIT_EXCEEDED"
  | "SECURITY_VIOLATED"
  | "CRASHED"
  | "INPUT_PREPARATION_CRASHED"
  | "CHALLENGED"
  | "SKIPPED"
  | "TESTING"
  | "REJECTED";

export interface NormalizedSubmission {
  id: number;
  contestId: number;
  problemIndex: string;
  problemName: string;
  participantType: ParticipantType;
  verdict: SubmissionVerdict | null;
  relativeTimeSeconds: number;
  creationTimeSeconds: number;
}

export interface UserProfile {
  handle: string;
  displayHandle: string;
  rank: string | null;
  rating: number | null;
  maxRank: string | null;
  maxRating: number | null;
}

export interface UserRatingChange {
  contestId: number;
  contestName: string;
  handle: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

export interface PlatformProvider {
  platform: Platform;
  fetchContests(): Promise<NormalizedContest[]>;
  fetchProblems(): Promise<{ problems: NormalizedProblem[]; solvedCounts: Record<string, number> }>;
  fetchUserInfo(handle: string): Promise<UserProfile>;
  fetchUserRatingHistory(handle: string): Promise<UserRatingChange[]>;
  fetchUserSubmissions(handle: string, from?: number, count?: number): Promise<NormalizedSubmission[]>;
}

