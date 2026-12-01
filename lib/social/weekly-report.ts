import { calculateStreak, getPreviousDateStr, SheetDailySetState } from "@/lib/sheets/streak";

export interface SolvedProblemItem {
  problem_id: string;
  name?: string | null;
  rating?: number | null;
  tags?: string[] | null;
  solved_at: string | null;
  url?: string | null;
}

export interface WeeklyReportSummary {
  weeklySolves: number;
  completeDays: number;
  activeStreak: number;
  longestStreak: number;
  toughestProblem: {
    id: string;
    name: string;
    rating: number;
    url: string;
  } | null;
  topTags: Array<{ tag: string; count: number }>;
  startDate: string;
  endDate: string;
}

/**
 * Builds weekly practice report across the last 7 calendar days in the specified timezone.
 *
 * @param dailySets User's daily practice sets
 * @param items Solved problem items (from daily sets and/or user stats)
 * @param now Current time (Date or ISO string)
 * @param timezone IANA timezone (e.g. "Asia/Kolkata", "UTC")
 */
export function buildWeeklyReport(
  dailySets: SheetDailySetState[],
  items: SolvedProblemItem[],
  now: Date | string,
  timezone: string
): WeeklyReportSummary {
  const nowDate = typeof now === "string" ? new Date(now) : now;

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  }

  const todayStr = formatter.format(nowDate);

  // Compute the 7 calendar days ending today in the specified timezone
  const last7Days: string[] = [];
  let currDate = todayStr;
  for (let i = 0; i < 7; i++) {
    last7Days.push(currDate);
    currDate = getPreviousDateStr(currDate);
  }
  const dateSet = new Set(last7Days);
  const startDate = last7Days[6];
  const endDate = todayStr;

  // Complete days among the last 7 days
  const setMap = new Map<string, boolean>();
  for (const set of dailySets) {
    const isComplete =
      set.items.length > 0 && set.items.every((it) => it.solved_at !== null);
    // OR-merge sets that share a date (one per sheet), as calculateStreak does.
    setMap.set(set.set_date, (setMap.get(set.set_date) ?? false) || isComplete);
  }

  let completeDays = 0;
  for (const d of last7Days) {
    if (setMap.get(d) === true) {
      completeDays++;
    }
  }

  // Active streak metrics
  const streakStats = calculateStreak(dailySets, todayStr);

  // Filter solves that occurred within the 7-day calendar window
  const weeklySolvedItems = items.filter((item) => {
    if (!item.solved_at) return false;
    try {
      const itemDate = formatter.format(new Date(item.solved_at));
      return dateSet.has(itemDate);
    } catch {
      return false;
    }
  });

  const weeklySolves = weeklySolvedItems.length;

  // Toughest solved problem (highest rated)
  let toughest: { id: string; name: string; rating: number; url: string } | null = null;
  for (const item of weeklySolvedItems) {
    if (typeof item.rating === "number" && !isNaN(item.rating)) {
      if (!toughest || item.rating > toughest.rating) {
        let problemUrl = item.url;
        if (!problemUrl) {
          const rawId = item.problem_id.replace(/^cf:/, "");
          const lastColon = rawId.lastIndexOf(":");
          if (lastColon !== -1) {
            const contest = rawId.slice(0, lastColon);
            const index = rawId.slice(lastColon + 1);
            problemUrl = `https://codeforces.com/contest/${contest}/problem/${index}`;
          } else {
            problemUrl = `https://codeforces.com/problemset/problem/${rawId}`;
          }
        }

        toughest = {
          id: item.problem_id,
          name: item.name || item.problem_id,
          rating: item.rating,
          url: problemUrl,
        };
      }
    }
  }

  // Tag frequency ranking
  const tagCounts = new Map<string, number>();
  for (const item of weeklySolvedItems) {
    if (Array.isArray(item.tags)) {
      for (const tag of item.tags) {
        const trimmed = tag.trim().toLowerCase();
        if (trimmed) {
          tagCounts.set(trimmed, (tagCounts.get(trimmed) || 0) + 1);
        }
      }
    }
  }

  const topTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag);
    })
    .slice(0, 5);

  return {
    weeklySolves,
    completeDays,
    activeStreak: streakStats.currentStreak,
    longestStreak: streakStats.longestStreak,
    toughestProblem: toughest,
    topTags,
    startDate,
    endDate,
  };
}

/**
 * One solved entry per canonical problem for the weekly report. A daily-set
 * solve is stored twice (daily_set_items.solved_at and user_problem_stats.first_ac_at, the
 * latter keyed by canonical id), so the raw union counted it twice. Keeps the earliest
 * solve time and the daily item's concrete problem id (used for metadata and the link).
 */
export function mergeSolvedItems(
  dailyItems: Array<{ problem_id: string; canonical_id?: string | null; solved_at: string | null }>,
  statsRows: Array<{ problem_id: string; first_ac_at: string | null }>
): SolvedProblemItem[] {
  const byCanonical = new Map<string, SolvedProblemItem>();
  const add = (key: string, problemId: string, solvedAt: string) => {
    const prev = byCanonical.get(key);
    if (!prev || (prev.solved_at !== null && Date.parse(solvedAt) < Date.parse(prev.solved_at))) {
      byCanonical.set(key, { problem_id: prev?.problem_id ?? problemId, solved_at: solvedAt });
    }
  };
  for (const it of dailyItems) {
    if (it.solved_at) add(it.canonical_id || it.problem_id, it.problem_id, it.solved_at);
  }
  for (const st of statsRows) {
    if (st.first_ac_at) add(st.problem_id, st.problem_id, st.first_ac_at);
  }
  return Array.from(byCanonical.values());
}
