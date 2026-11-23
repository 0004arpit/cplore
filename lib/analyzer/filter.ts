import { ResponseContest, ResponseProblem, ProblemStatus } from "../providers/codeforces/classify";
import { ProblemWithContestContext } from "./sort";

export interface AnalyzerFilters {
  status?: ProblemStatus[];
  divisions?: string[];
  ratingMin?: number | null;
  ratingMax?: number | null;
  tags?: string[]; // simple multi-select OR filter
  hideSolved?: boolean;
}

/**
 * Filter individual problem by status, rating range, tags (OR), and hideSolved.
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

  // Tags filter (OR match: problem must have at least one selected tag)
  if (filters.tags && filters.tags.length > 0) {
    const hasTag = filters.tags.some((t) => problem.tags.includes(t));
    if (!hasTag) return false;
  }

  return true;
}

/**
 * Filters contests and their nested problems.
 * Contests whose division is not in filters, or who have 0 problems matching filters, are excluded.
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

