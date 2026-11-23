import { ResponseContest, ProblemStatus } from "../providers/codeforces/classify";
import { AnalyzerFilters, matchesProblemFilter } from "./filter";
import { paginateItems, PaginatedResult } from "./paginate";

export interface MostFailedProblem {
  id: string; // e.g. "cf:1900:B"
  contestId: string; // e.g. "cf:1900"
  contestName: string;
  contestStart: string | null;
  contestDivision: string | null;
  index: string;
  name: string;
  rating: number | null;
  status: ProblemStatus;
  failed: number;
  attempts: number;
  fails: Record<string, number>;
  url: string;
  tags: string[];
}

export const VERDICT_ABBREVIATIONS: Record<string, string> = {
  WRONG_ANSWER: "WA",
  TIME_LIMIT_EXCEEDED: "TLE",
  MEMORY_LIMIT_EXCEEDED: "MLE",
  COMPILATION_ERROR: "CE",
  RUNTIME_ERROR: "RE",
  IDLENESS_LIMIT_EXCEEDED: "ILE",
  CHALLENGED: "HACK",
  CRASHED: "CRASH",
  PRESENTATION_ERROR: "PE",
  SECURITY_VIOLATED: "SV",
};

/**
 * Formats a failure breakdown dictionary into a compact string like "3 WA, 1 TLE".
 */
export function formatVerdictBreakdown(fails: Record<string, number>): string {
  const parts: string[] = [];
  // Sort descending by count, then alphabetically by verdict
  const entries = Object.entries(fails).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0]);
  });

  for (const [verdict, count] of entries) {
    if (count <= 0) continue;
    const abbr = VERDICT_ABBREVIATIONS[verdict] || verdict;
    parts.push(`${count} ${abbr}`);
  }

  return parts.length > 0 ? parts.join(", ") : "0 failures";
}

/**
 * Compares two failed problems per CpLore Phase 2 specification:
 * 1. RED (attempted, never accepted) problems come first.
 * 2. Descending by failed count.
 * 3. Tie-breaker: attempts desc.
 * 4. Tie-breaker: rating desc (nulls last).
 * 5. Tie-breaker: contest date desc.
 * 6. Tie-breaker: id asc (deterministic).
 */
export function compareMostFailed(a: MostFailedProblem, b: MostFailedProblem): number {
  // 1. Red (attempted) problems first
  const aIsRed = a.status === "attempted";
  const bIsRed = b.status === "attempted";
  if (aIsRed && !bIsRed) return -1;
  if (!aIsRed && bIsRed) return 1;

  // 2. Failed count desc
  if (b.failed !== a.failed) {
    return b.failed - a.failed;
  }

  // 3. Attempts desc
  if (b.attempts !== a.attempts) {
    return b.attempts - a.attempts;
  }

  // 4. Rating desc (nulls last)
  if (a.rating === null && b.rating !== null) return 1;
  if (a.rating !== null && b.rating === null) return -1;
  if (a.rating !== null && b.rating !== null && a.rating !== b.rating) {
    return b.rating - a.rating;
  }

  // 5. Contest date desc
  const dateA = a.contestStart ? new Date(a.contestStart).getTime() : 0;
  const dateB = b.contestStart ? new Date(b.contestStart).getTime() : 0;
  if (dateB !== dateA) {
    return dateB - dateA;
  }

  // 6. Deterministic tie-breaker
  return a.id.localeCompare(b.id, undefined, { numeric: true });
}

/**
 * Collects, filters, and ranks all problems with failed > 0 from attended contests.
 */
export function getMostFailedProblems(
  contests: ResponseContest[],
  filters: AnalyzerFilters,
  unresolvedOnly = false
): MostFailedProblem[] {
  const problems: MostFailedProblem[] = [];

  for (const c of contests) {
    // Division filter
    if (filters.divisions && filters.divisions.length > 0) {
      if (!c.division || !filters.divisions.includes(c.division)) {
        continue;
      }
    }

    // Date range filter
    if (filters.from || filters.to) {
      if (!c.start) continue;
      const cDate = c.start.slice(0, 10);
      if (filters.from && cDate < filters.from) continue;
      if (filters.to && cDate > filters.to) continue;
    }

    for (const p of c.problems) {
      // Must have failed attempts
      if (!p.failed || p.failed <= 0) continue;

      // Unresolved (Red) only filter
      if (unresolvedOnly && p.status !== "attempted") continue;

      // Apply problem filters (status, rating range, tags, hideSolved)
      if (!matchesProblemFilter(p, filters, c.division)) continue;

      problems.push({
        id: p.id,
        contestId: c.id,
        contestName: c.name,
        contestStart: c.start,
        contestDivision: c.division,
        index: p.index,
        name: p.name,
        rating: p.rating,
        status: p.status,
        failed: p.failed,
        attempts: p.attempts,
        fails: p.fails || {},
        url: p.url,
        tags: p.tags,
      });
    }
  }

  // Sort using the canonical comparison function
  return problems.sort(compareMostFailed);
}

/**
 * Paginates most-failed problems strictly at 20 items per page.
 */
export function paginateMostFailed(
  problems: MostFailedProblem[],
  page: number,
  pageSize = 20
): PaginatedResult<MostFailedProblem> {
  return paginateItems(problems, page, pageSize);
}
