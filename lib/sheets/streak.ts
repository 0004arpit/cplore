/**
 * Pure Streak Engine.
 *
 * Rules:
 * - A day is COMPLETE iff its set has >= 1 item and every item has solved_at !== null.
 * - Current streak = number of consecutive complete days ending today (if today is complete),
 *   else ending yesterday (an unfinished today does not break the streak yet).
 * - A past day with no set or an unfinished set breaks the streak.
 * - Longest streak, total complete days, total problems done: derived purely from state.
 * - Never stored as a counter in the database.
 */

export interface SheetItemState {
  id?: number | string;
  position: number;
  problem_id: string;
  canonical_id: string;
  solved_at: string | null;
}

export interface SheetDailySetState {
  set_date: string; // YYYY-MM-DD
  items: SheetItemState[];
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalCompleteDays: number;
  totalProblemsSolved: number;
  isTodayComplete: boolean;
  streakActive: boolean;
}

/**
 * Returns previous calendar day string (YYYY-MM-DD).
 */
export function getPreviousDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map((s) => parseInt(s, 10));
  const prevDate = new Date(Date.UTC(y, m - 1, d - 1));
  return prevDate.toISOString().slice(0, 10);
}

/**
 * Calculates streak metrics purely from the collection of daily sets and today's date string.
 *
 * @param dailySets Array of daily sets with their items.
 * @param todayStr Today's date string (YYYY-MM-DD) in the sheet's timezone.
 */
export function calculateStreak(
  dailySets: SheetDailySetState[],
  todayStr: string
): StreakStats {
  // Map date -> isComplete
  const setMap = new Map<string, { complete: boolean; solvedCount: number }>();
  let totalProblemsSolved = 0;

  for (const set of dailySets) {
    const hasItems = set.items.length > 0;
    const allSolved = hasItems && set.items.every((item) => item.solved_at !== null);
    const solvedCount = set.items.filter((item) => item.solved_at !== null).length;

    totalProblemsSolved += solvedCount;
    // Several sets can share a date (one per sheet in the social views). A date is
    // complete if ANY of its sets is complete; never let a later set overwrite an earlier
    // one (that made the result depend on database row order). One sheet has at most one
    // set per date (unique (sheet_id, set_date)), so per-sheet streaks are unchanged.
    const prev = setMap.get(set.set_date);
    setMap.set(set.set_date, {
      complete: (prev?.complete ?? false) || allSolved,
      solvedCount: (prev?.solvedCount ?? 0) + solvedCount,
    });
  }

  const todayState = setMap.get(todayStr);
  const isTodayComplete = Boolean(todayState?.complete);

  // 1. Current Streak calculation:
  // Starts from today if today is complete, or starts from yesterday if today is incomplete
  let currentStreak = 0;
  let checkDate = isTodayComplete ? todayStr : getPreviousDateStr(todayStr);

  while (true) {
    const state = setMap.get(checkDate);
    if (state && state.complete) {
      currentStreak++;
      checkDate = getPreviousDateStr(checkDate);
    } else {
      break;
    }
  }

  // 2. Longest Streak & Total Complete Days:
  // Sort all unique dates ascending
  const sortedDates = Array.from(setMap.keys()).sort();
  let longestStreak = 0;
  let runningStreak = 0;
  let prevDate: string | null = null;
  let totalCompleteDays = 0;

  for (const date of sortedDates) {
    const state = setMap.get(date);
    if (!state || !state.complete) {
      runningStreak = 0;
      prevDate = date;
      continue;
    }

    totalCompleteDays++;

    if (prevDate === null) {
      runningStreak = 1;
    } else {
      const expectedPrev = getPreviousDateStr(date);
      if (prevDate === expectedPrev && (setMap.get(prevDate)?.complete ?? false)) {
        runningStreak++;
      } else {
        runningStreak = 1;
      }
    }

    if (runningStreak > longestStreak) {
      longestStreak = runningStreak;
    }
    prevDate = date;
  }

  return {
    currentStreak,
    longestStreak,
    totalCompleteDays,
    totalProblemsSolved,
    isTodayComplete,
    streakActive: currentStreak > 0,
  };
}
