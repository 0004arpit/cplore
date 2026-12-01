/**
 * Pure helpers turning the Codeforces fold state into daily-set solve checks and
 * user_problem_stats rows.
 *
 * The fold keeps, per canonical problem:
 *   ac = creationTimeSeconds (Unix epoch seconds) of the FIRST accepted submission, any mode
 *   at = relativeTimeSeconds (seconds INTO the contest), only for modes C/O/V
 * Solve checks must use `ac`. `at` is a duration, not a timestamp.
 */
import type { ProblemStats } from "@/lib/providers/codeforces/fold";
import { isSubmissionOnSetDate } from "./timezone";

/**
 * canonical_id -> epoch seconds of the first AC, for EVERY solved problem regardless of
 * participation mode (contest, out-of-competition, virtual or practice).
 */
export function buildSolvedMapFromStats(
  stats: Record<string, ProblemStats> | null | undefined
): Map<string, number> {
  const solved = new Map<string, number>();
  if (!stats) return solved;
  for (const [canonicalId, s] of Object.entries(stats)) {
    if (s && typeof s.ac === "number" && Number.isFinite(s.ac)) {
      solved.set(canonicalId, s.ac);
    }
  }
  return solved;
}

export interface DailySetItemLike {
  id: number;
  canonical_id: string;
  solved_at: string | null;
}

/**
 * Returns the unsolved items whose first AC (epoch seconds) falls on set_date in the
 * set's timezone, with the ISO timestamp to store in daily_set_items.solved_at.
 */
export function selectItemsSolvedOnSetDate(
  items: DailySetItemLike[],
  solvedMap: Map<string, number>,
  setDate: string,
  timezone: string
): Array<{ id: number; solvedAtIso: string }> {
  const out: Array<{ id: number; solvedAtIso: string }> = [];
  for (const item of items) {
    if (item.solved_at !== null) continue;
    const acSec = solvedMap.get(item.canonical_id);
    if (acSec === undefined) continue;
    const acMs = acSec * 1000;
    if (isSubmissionOnSetDate(acMs, setDate, timezone)) {
      out.push({ id: item.id, solvedAtIso: new Date(acMs).toISOString() });
    }
  }
  return out;
}

export interface UserProblemStatsRow {
  user_id: string;
  platform: string;
  problem_id: string;
  first_attempt_at: string | null;
  first_ac_at: string | null;
  attempts: number;
  fail_counts: Record<string, number>;
  first_ac_mode: "C" | "O" | "V" | "P" | null;
  first_ac_seconds: number | null;
}

function epochToIso(sec: number | null | undefined): string | null {
  if (typeof sec !== "number" || !Number.isFinite(sec)) return null;
  return new Date(sec * 1000).toISOString();
}

/**
 * Builds user_problem_stats rows (0003_accounts.sql) from fold stats:
 * "After linking: the server fetches the full history once and writes user_problem_stats".
 */
export function buildUserProblemStatsRows(
  userId: string,
  platform: string,
  stats: Record<string, ProblemStats> | null | undefined
): UserProblemStatsRow[] {
  if (!stats) return [];
  return Object.entries(stats).map(([canonicalId, s]) => ({
    user_id: userId,
    platform,
    problem_id: canonicalId,
    first_attempt_at: epochToIso(s.fa),
    first_ac_at: epochToIso(s.ac),
    attempts: s.n,
    fail_counts: { ...s.f },
    first_ac_mode: s.am,
    first_ac_seconds: s.am === "C" || s.am === "O" || s.am === "V" ? s.at ?? null : null,
  }));
}

function sameInstant(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return Date.parse(a) === Date.parse(b);
}

function sameCounts(
  a: Record<string, number> | null | undefined,
  b: Record<string, number> | null | undefined
): boolean {
  const ea = Object.entries(a ?? {}).sort(([x], [y]) => x.localeCompare(y));
  const eb = Object.entries(b ?? {}).sort(([x], [y]) => x.localeCompare(y));
  return JSON.stringify(ea) === JSON.stringify(eb);
}

export type ExistingUserProblemStatsRow = Omit<UserProblemStatsRow, "user_id" | "platform">;

/**
 * Returns only the rows that are new or differ from what is stored, so each refresh
 * writes incrementally instead of rewriting the whole history.
 */
export function diffUserProblemStatsRows(
  next: UserProblemStatsRow[],
  existing: ExistingUserProblemStatsRow[]
): UserProblemStatsRow[] {
  const byId = new Map(existing.map((r) => [r.problem_id, r]));
  return next.filter((row) => {
    const old = byId.get(row.problem_id);
    if (!old) return true;
    return !(
      sameInstant(old.first_attempt_at, row.first_attempt_at) &&
      sameInstant(old.first_ac_at, row.first_ac_at) &&
      old.attempts === row.attempts &&
      sameCounts(old.fail_counts, row.fail_counts) &&
      (old.first_ac_mode ?? null) === row.first_ac_mode &&
      (old.first_ac_seconds ?? null) === row.first_ac_seconds
    );
  });
}
