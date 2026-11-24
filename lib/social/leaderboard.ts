/**
 * Pure Leaderboard & Privacy Filter Engine.
 *
 * Rules:
 * - Deterministic sorting: verified solves descending -> current streak descending -> handle ascending (case-insensitive) -> userId.
 * - Standard rank assignments: tied entries receive identical rank.
 * - Privacy filtering: only opt-in friends (is_public = true) or the viewer themselves are visible.
 */

export interface LeaderboardEntry {
  userId: string;
  handle: string | null;
  displayName: string | null;
  isPublic: boolean;
  weeklySolves: number;
  allTimeSolves: number;
  currentStreak: number;
  longestStreak: number;
  rank?: number;
  isAcceptedFriend?: boolean;
}

/**
 * Sorts leaderboard entries deterministically and assigns standard ranks.
 *
 * @param entries Raw candidate entries
 * @param metric "weekly" or "all_time" (default "weekly")
 */
export function rankLeaderboardEntries(
  entries: LeaderboardEntry[],
  metric: "weekly" | "all_time" = "weekly"
): LeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => {
    const solvesA = metric === "weekly" ? a.weeklySolves : a.allTimeSolves;
    const solvesB = metric === "weekly" ? b.weeklySolves : b.allTimeSolves;

    if (solvesB !== solvesA) {
      return solvesB - solvesA;
    }

    if (b.currentStreak !== a.currentStreak) {
      return b.currentStreak - a.currentStreak;
    }

    const handleA = (a.handle || a.displayName || "").toLowerCase();
    const handleB = (b.handle || b.displayName || "").toLowerCase();
    if (handleA < handleB) return -1;
    if (handleA > handleB) return 1;

    return a.userId.localeCompare(b.userId);
  });

  let currentRank = 1;
  return sorted.map((entry, index) => {
    if (index > 0) {
      const prev = sorted[index - 1];
      const prevSolves = metric === "weekly" ? prev.weeklySolves : prev.allTimeSolves;
      const currSolves = metric === "weekly" ? entry.weeklySolves : entry.allTimeSolves;
      if (currSolves !== prevSolves || entry.currentStreak !== prev.currentStreak) {
        currentRank = index + 1;
      }
    } else {
      currentRank = 1;
    }

    return {
      ...entry,
      rank: currentRank,
    };
  });
}

/**
 * Privacy filter: guarantees non-public users (other than the viewer themselves)
 * and unaccepted friendships are never exposed.
 *
 * @param entries Candidate leaderboard entries
 * @param viewerId UUID of the authenticated caller
 */
export function filterOptInFriends(
  entries: LeaderboardEntry[],
  viewerId: string
): LeaderboardEntry[] {
  return entries.filter((entry) => {
    // 1. Viewer is always allowed to see their own entry on their own leaderboard
    if (entry.userId === viewerId) {
      return true;
    }

    // 2. Non-viewer must have explicitly opted in (isPublic === true)
    if (!entry.isPublic) {
      return false;
    }

    // 3. If friendship status is explicitly tracked, must be accepted
    if (entry.isAcceptedFriend !== undefined && !entry.isAcceptedFriend) {
      return false;
    }

    return true;
  });
}
