import { CompactContest, CompactProblem } from "./compact";
import { DIVISION_ORDER, parseDivision } from "../providers/codeforces/division";
import { Division } from "../providers/types";
import { compareRatingChange } from "./sort";

export interface ProblemGroup {
  baseLetter: string;
  isSubversion: boolean;
  problems: CompactProblem[];
}

/**
 * Natural index ordering ( / A6):
 * Sorts problem indices alphabetically by letter prefix, then numerically by suffix:
 * A -> B1 -> B2 -> C -> D1 -> D2 -> E.
 * For irregular indices, falls back to catalogue position, then name, then raw index,
 * preserving strict transitivity.
 */
export function compareProblemIndices(
  aIdx: string,
  bIdx: string,
  aPos?: number,
  bPos?: number,
  aName?: string,
  bName?: string
): number {
  if (aIdx === bIdx) return 0;

  const matchA = aIdx.match(/^([A-Za-z]+)(\d*)$/);
  const matchB = bIdx.match(/^([A-Za-z]+)(\d*)$/);

  if (matchA && matchB) {
    const letterA = matchA[1];
    const numA = matchA[2];
    const letterB = matchB[1];
    const numB = matchB[2];

    const letterCmp = letterA.localeCompare(letterB);
    if (letterCmp !== 0) return letterCmp;

    const nA = numA ? parseInt(numA, 10) : 0;
    const nB = numB ? parseInt(numB, 10) : 0;
    if (nA !== nB) return nA - nB;
  }

  // Fallback for irregular indices: catalogue position, then name, then raw index
  if (aPos !== undefined && bPos !== undefined && aPos !== bPos) {
    return aPos - bPos;
  }
  if (aName && bName && aName !== bName) {
    return aName.localeCompare(bName);
  }
  return aIdx.localeCompare(bIdx, undefined, { numeric: true });
}

/**
 * Groups adjacent problems sharing the same letter base into joined visual blocks.
 */
export function groupProblemsBySubversion(problems: CompactProblem[]): ProblemGroup[] {
  const groups: ProblemGroup[] = [];
  let currentGroup: ProblemGroup | null = null;

  for (const p of problems) {
    const match = p.i.match(/^([A-Za-z]+)(\d*)$/);
    const base = match ? match[1] : p.i;
    const hasNum = Boolean(match && match[2]);

    if (currentGroup && currentGroup.baseLetter === base && hasNum) {
      currentGroup.problems.push(p);
      currentGroup.isSubversion = true;
    } else {
      currentGroup = {
        baseLetter: base,
        isSubversion: false,
        problems: [p],
      };
      groups.push(currentGroup);
    }
  }

  for (const g of groups) {
    if (g.problems.length > 1) {
      g.isSubversion = true;
    }
  }

  return groups;
}

export type UnsolvedMode = "both" | "attempted_only" | "never_only";

export type ContestSortKey =
  | "date"
  | "division"
  | "ratingChange"
  | "unsolvedCount"
  | "lowestUnsolved"
  | "highestUnsolved";

export interface ContestSortKeys {
  lowKey: number;        // Min rating of unsolved problems (+infinity if none)
  highKey: number;       // Max rating of unsolved problems (+infinity if unrated, -infinity if none)
  unsolvedCount: number; // Count of matching unsolved problems
}

/**
 * Computes sorting keys for a contest based on unsolved problems (A6).
 * Unrated problems count as +Infinity for rating keys.
 * "Has unsolved" is defined strictly by unsolvedCount > 0.
 */
export function computeContestUnsolvedKeys(
  contest: CompactContest,
  unsolvedMode: UnsolvedMode,
  filterFn?: (p: CompactProblem) => boolean
): ContestSortKeys {
  let lowKey = Infinity;
  let highKey = -Infinity;
  let unsolvedCount = 0;

  for (const p of contest.problems) {
    if (filterFn && !filterFn(p)) continue;

    const isUnsolved =
      (unsolvedMode === "both" && (p.s === 0 || p.s === 1)) ||
      (unsolvedMode === "attempted_only" && p.s === 1) ||
      (unsolvedMode === "never_only" && p.s === 0);

    if (isUnsolved) {
      unsolvedCount++;
      const r = p.r ?? Infinity; // Unrated = +Infinity ( / A6)
      if (r < lowKey) lowKey = r;
      if (r > highKey) highKey = r;
    }
  }

  if (unsolvedCount === 0) {
    lowKey = Infinity;
    highKey = Infinity;
  }

  return { lowKey, highKey, unsolvedCount };
}

/**
 * Maps a division string to its index in the canonical DIVISION_ORDER array (A6).
 */
export function getDivisionOrder(div: string | null): number {
  if (!div) return DIVISION_ORDER.indexOf("other");

  if (DIVISION_ORDER.includes(div as Division)) {
    return DIVISION_ORDER.indexOf(div as Division);
  }

  const parsed = parseDivision(div);
  return DIVISION_ORDER.indexOf(parsed);
}

function tieBreak(a: CompactContest, b: CompactContest): number {
  const dateA = a.date ? new Date(a.date).getTime() : 0;
  const dateB = b.date ? new Date(b.date).getTime() : 0;
  const dateDiff = dateB - dateA;
  if (dateDiff !== 0) return dateDiff;
  return a.id.localeCompare(b.id, undefined, { numeric: true });
}

/**
 * Sorts compact contests according to the 6 supported sort fields ( / A6).
 * Contests with unsolvedCount == 0 sort strictly last in BOTH directions for lowestUnsolved and highestUnsolved.
 */
export function sortContestRows(
  contests: CompactContest[],
  sortKey: ContestSortKey,
  direction: "asc" | "desc",
  unsolvedMode: UnsolvedMode = "both",
  filterFn?: (p: CompactProblem) => boolean
): CompactContest[] {
  const keysMap = new Map<string, ContestSortKeys>();
  for (const c of contests) {
    keysMap.set(c.id, computeContestUnsolvedKeys(c, unsolvedMode, filterFn));
  }

  return [...contests].sort((a, b) => {
    const keysA = keysMap.get(a.id)!;
    const keysB = keysMap.get(b.id)!;

    if (sortKey === "lowestUnsolved" || sortKey === "highestUnsolved") {
      const hasUnsolvedA = keysA.unsolvedCount > 0;
      const hasUnsolvedB = keysB.unsolvedCount > 0;

      // Invariant: Contests with NO matching unsolved problem ALWAYS sort last in BOTH directions (A6)
      if (!hasUnsolvedA && !hasUnsolvedB) return tieBreak(a, b);
      if (!hasUnsolvedA) return 1;
      if (!hasUnsolvedB) return -1;

      const valA = sortKey === "lowestUnsolved" ? keysA.lowKey : keysA.highKey;
      const valB = sortKey === "lowestUnsolved" ? keysB.lowKey : keysB.highKey;

      if (valA !== valB) {
        return direction === "asc" ? (valA < valB ? -1 : 1) : (valA > valB ? -1 : 1);
      }
      return tieBreak(a, b);
    }

    if (sortKey === "unsolvedCount") {
      if (keysA.unsolvedCount !== keysB.unsolvedCount) {
        return direction === "asc"
          ? keysA.unsolvedCount - keysB.unsolvedCount
          : keysB.unsolvedCount - keysA.unsolvedCount;
      }
      return tieBreak(a, b);
    }

    if (sortKey === "ratingChange") {
      const cmp = compareRatingChange(a.delta, b.delta, direction);
      if (cmp !== 0) return cmp;
      return tieBreak(a, b);
    }

    if (sortKey === "division") {
      const ordA = getDivisionOrder(a.div);
      const ordB = getDivisionOrder(b.div);
      if (ordA !== ordB) {
        return direction === "asc" ? ordA - ordB : ordB - ordA;
      }
      return tieBreak(a, b);
    }

    // Default: date (newest first for desc, oldest first for asc)
    const dateA = a.date ? new Date(a.date).getTime() : 0;
    const dateB = b.date ? new Date(b.date).getTime() : 0;
    const dateCmp = dateB - dateA;
    if (dateCmp !== 0) {
      return direction === "asc" ? -dateCmp : dateCmp;
    }
    return tieBreak(a, b);
  });
}
