import { DIVISION_ORDER } from "../providers/codeforces/division";
import { Division } from "../providers/types";
import { ResponseContest, ResponseProblem } from "../providers/codeforces/classify";

export type SortDirection = "asc" | "desc";
export type ContestSortField = "date" | "division" | "ratingChange";
export type ProblemSortField =
  | "rating"
  | "date"
  | "failed"
  | "solvedBy"
  | "division"
  | "index"
  | "ratingChange";

/**
 * Null-safe rating comparator:
 * Unrated problems (rating = NULL) sort LAST in ascending order,
 * and FIRST in descending order.
 */
export function compareProblemRating(
  a: number | null,
  b: number | null,
  dir: SortDirection = "asc"
): number {
  if (a === null && b === null) return 0;
  if (a === null) return dir === "asc" ? 1 : -1;
  if (b === null) return dir === "asc" ? -1 : 1;
  return dir === "asc" ? a - b : b - a;
}

/**
 * Null-safe ratingChange comparator:
 * Null rating changes sort LAST in ascending order,
 * and FIRST in descending order.
 */
export function compareRatingChange(
  a: number | null,
  b: number | null,
  dir: SortDirection = "asc"
): number {
  if (a === null && b === null) return 0;
  if (a === null) return dir === "asc" ? 1 : -1;
  if (b === null) return dir === "asc" ? -1 : 1;
  return dir === "asc" ? a - b : b - a;
}

export function sortContests(
  contests: ResponseContest[],
  field: ContestSortField = "date",
  dir: SortDirection = "desc"
): ResponseContest[] {
  return [...contests].sort((a, b) => {
    let cmp = 0;
    if (field === "date") {
      const timeA = a.start ? new Date(a.start).getTime() : 0;
      const timeB = b.start ? new Date(b.start).getTime() : 0;
      cmp = timeA - timeB;
    } else if (field === "division") {
      const idxA = DIVISION_ORDER.indexOf((a.division as Division) ?? "other");
      const idxB = DIVISION_ORDER.indexOf((b.division as Division) ?? "other");
      cmp = idxA - idxB;
    } else if (field === "ratingChange") {
      const rcCmp = compareRatingChange(a.ratingChange, b.ratingChange, dir);
      if (rcCmp !== 0) return rcCmp;
    }
    return dir === "asc" ? cmp : -cmp;
  });
}

export interface ProblemWithContestContext extends ResponseProblem {
  contestStart: string | null;
  contestDivision: string | null;
  contestRatingChange: number | null;
}

export function sortProblems(
  problems: ProblemWithContestContext[],
  field: ProblemSortField = "index",
  dir: SortDirection = "asc"
): ProblemWithContestContext[] {
  return [...problems].sort((a, b) => {
    if (field === "rating") {
      return compareProblemRating(a.rating, b.rating, dir);
    }

    let cmp = 0;
    if (field === "date") {
      const timeA = a.contestStart ? new Date(a.contestStart).getTime() : 0;
      const timeB = b.contestStart ? new Date(b.contestStart).getTime() : 0;
      cmp = timeA - timeB;
    } else if (field === "failed") {
      cmp = a.failed - b.failed;
    } else if (field === "solvedBy") {
      cmp = a.solvedBy - b.solvedBy;
    } else if (field === "division") {
      const idxA = DIVISION_ORDER.indexOf((a.contestDivision as Division) ?? "other");
      const idxB = DIVISION_ORDER.indexOf((b.contestDivision as Division) ?? "other");
      cmp = idxA - idxB;
    } else if (field === "index") {
      cmp = a.index.localeCompare(b.index);
    } else if (field === "ratingChange") {
      const rcCmp = compareRatingChange(a.contestRatingChange, b.contestRatingChange, dir);
      if (rcCmp !== 0) return rcCmp;
    }

    return dir === "asc" ? cmp : -cmp;
  });
}

