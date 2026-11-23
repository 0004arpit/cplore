import { ResponseContest, ResponseProblem, ProblemStatus } from "../providers/codeforces/classify";
import { CompactProblem } from "./compact";
import { ProblemWithContestContext } from "./sort";

export interface AnalyzerFilters {
  status?: ProblemStatus[];
  divisions?: string[];
  ratingMin?: number | null;
  ratingMax?: number | null;
  tags?: string[]; // multi-select tags
  tagMode?: "or" | "and";
  exTags?: string[]; // excluded tags
  from?: string | null; // ISO YYYY-MM-DD
  to?: string | null;   // ISO YYYY-MM-DD
  hideSolved?: boolean;
}

const STATUS_NUM_TO_STR: Record<0 | 1 | 2 | 3, ProblemStatus> = {
  0: "never",
  1: "attempted",
  2: "upsolved",
  3: "solved_in_contest",
};

/**
 * Filter individual compact problem by status, rating range, tags (AND/OR), excluded tags, and hideSolved.
 */
export function isCompactProblemMatching(
  p: CompactProblem,
  filters: AnalyzerFilters,
  tagDict: string[]
): boolean {
  if (filters.status && filters.status.length > 0) {
    const sStr = STATUS_NUM_TO_STR[p.s];
    if (!filters.status.includes(sStr)) return false;
  }
  if (filters.ratingMin !== null && filters.ratingMin !== undefined) {
    if (p.r === null || p.r < filters.ratingMin) return false;
  }
  if (filters.ratingMax !== null && filters.ratingMax !== undefined) {
    if (p.r === null || p.r > filters.ratingMax) return false;
  }
  // Excluded tags check (overrides included tags)
  if (filters.exTags && filters.exTags.length > 0) {
    const pTags = (p.tags || []).map((idx) => tagDict[idx]);
    if (filters.exTags.some((t) => pTags.includes(t))) return false;
  }
  // Tags check (AND vs OR)
  if (filters.tags && filters.tags.length > 0) {
    const pTags = (p.tags || []).map((idx) => tagDict[idx]);
    if (filters.tagMode === "and") {
      if (!filters.tags.every((t) => pTags.includes(t))) return false;
    } else {
      if (!filters.tags.some((t) => pTags.includes(t))) return false;
    }
  }
  if (filters.hideSolved) {
    if (p.s === 3 || p.s === 2) return false;
  }
  return true;
}

/**
 * Filter individual problem by status, rating range, tags (AND/OR), excluded tags, and hideSolved.
 */
export function matchesProblemFilter(
  problem: ResponseProblem,
  filters: AnalyzerFilters,
  contestDivision?: string | null
): boolean {
  // Hide solved
  if (filters.hideSolved) {
    if (problem.status === "solved_in_contest" || problem.status === "upsolved") {
      return false;
    }
  }

  // Status filter
  if (filters.status && filters.status.length > 0) {
    if (!filters.status.includes(problem.status)) {
      return false;
    }
  }

  // Division filter (checked against contest division)
  if (filters.divisions && filters.divisions.length > 0 && contestDivision) {
    if (!filters.divisions.includes(contestDivision)) {
      return false;
    }
  }

  // Rating range filter
  if (problem.rating !== null) {
    if (filters.ratingMin !== undefined && filters.ratingMin !== null) {
      if (problem.rating < filters.ratingMin) return false;
    }
    if (filters.ratingMax !== undefined && filters.ratingMax !== null) {
      if (problem.rating > filters.ratingMax) return false;
    }
  } else {
    // If rating min or max is explicitly set, unrated problems are excluded from rating range
    if (filters.ratingMin !== undefined && filters.ratingMin !== null) return false;
    if (filters.ratingMax !== undefined && filters.ratingMax !== null) return false;
  }

  // Excluded tags filter (overrides included tags)
  if (filters.exTags && filters.exTags.length > 0) {
    const hasExTag = filters.exTags.some((t) => problem.tags.includes(t));
    if (hasExTag) return false;
  }

  // Tags filter (AND vs OR match)
  if (filters.tags && filters.tags.length > 0) {
    if (filters.tagMode === "and") {
      const hasAll = filters.tags.every((t) => problem.tags.includes(t));
      if (!hasAll) return false;
    } else {
      const hasAny = filters.tags.some((t) => problem.tags.includes(t));
      if (!hasAny) return false;
    }
  }

  return true;
}

/**
 * Filters contests and their nested problems.
 * Contests whose division or date is not in filters, or who have 0 problems matching filters, are excluded.
 */
export function filterContests(
  contests: ResponseContest[],
  filters: AnalyzerFilters
): ResponseContest[] {
  const result: ResponseContest[] = [];

  for (const c of contests) {
    if (filters.divisions && filters.divisions.length > 0) {
      if (!c.division || !filters.divisions.includes(c.division)) {
        continue;
      }
    }

    if (filters.from || filters.to) {
      if (!c.start) continue;
      const cDate = c.start.slice(0, 10);
      if (filters.from && cDate < filters.from) continue;
      if (filters.to && cDate > filters.to) continue;
    }

    const filteredProblems = c.problems.filter((p) =>
      matchesProblemFilter(p, filters, c.division)
    );

    if (filteredProblems.length > 0) {
      result.push({
        ...c,
        problems: filteredProblems,
      });
    }
  }

  return result;
}

/**
 * Flattens and filters problems for the All Problems flat table view.
 */
export function flattenAndFilterProblems(
  contests: ResponseContest[],
  filters: AnalyzerFilters
): ProblemWithContestContext[] {
  const allFlat: ProblemWithContestContext[] = [];

  for (const c of contests) {
    if (filters.divisions && filters.divisions.length > 0) {
      if (!c.division || !filters.divisions.includes(c.division)) {
        continue;
      }
    }

    if (filters.from || filters.to) {
      if (!c.start) continue;
      const cDate = c.start.slice(0, 10);
      if (filters.from && cDate < filters.from) continue;
      if (filters.to && cDate > filters.to) continue;
    }

    for (const p of c.problems) {
      if (matchesProblemFilter(p, filters, c.division)) {
        allFlat.push({
          ...p,
          contestStart: c.start,
          contestDivision: c.division,
          contestRatingChange: c.ratingChange,
        });
      }
    }
  }

  return allFlat;
}

