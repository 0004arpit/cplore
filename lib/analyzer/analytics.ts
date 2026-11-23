import { ResponseContest, ResponseProblem, ProblemStatus } from "../providers/codeforces/classify";
import { CompactRatingPoint, CompactContest, CompactProblem } from "./compact";
import { VERDICT_ABBREVIATIONS } from "./most-failed";
import { ProblemWithContestContext } from "./sort";

// ==========================================
// 1. Rating Series
// ==========================================
export interface RatingSeriesPoint {
  contestId: number;
  contestName: string;
  date: string; // ISO string
  timestamp: number;
  oldRating: number;
  newRating: number;
  delta: number;
}

export function computeRatingSeries(
  ratingHistory?: CompactRatingPoint[] | null
): RatingSeriesPoint[] {
  if (!ratingHistory || !Array.isArray(ratingHistory) || ratingHistory.length === 0) {
    return [];
  }

  return [...ratingHistory]
    .sort((a, b) => a.time - b.time)
    .map((pt) => ({
      contestId: pt.cId,
      contestName: pt.name,
      date: new Date(pt.time * 1000).toISOString(),
      timestamp: pt.time,
      oldRating: pt.oldR,
      newRating: pt.newR,
      delta: pt.newR - pt.oldR,
    }));
}

// ==========================================
// 2. Solved-by-Rating Histogram
// ==========================================
export interface RatingBucket {
  rating: string;
  ratingNum: number | null;
  solvedInContest: number;
  upsolved: number;
  attempted: number;
  totalSolved: number;
}

export function computeRatingHistogram(
  problems: ResponseProblem[]
): RatingBucket[] {
  // Buckets: 800 to 3500 in steps of 100, plus Unrated
  const bucketsMap = new Map<string, RatingBucket>();

  for (let r = 800; r <= 3500; r += 100) {
    const key = String(r);
    bucketsMap.set(key, {
      rating: key,
      ratingNum: r,
      solvedInContest: 0,
      upsolved: 0,
      attempted: 0,
      totalSolved: 0,
    });
  }

  bucketsMap.set("Unrated", {
    rating: "Unrated",
    ratingNum: null,
    solvedInContest: 0,
    upsolved: 0,
    attempted: 0,
    totalSolved: 0,
  });

  const seenCanonicals = new Set<string>();

  for (const p of problems) {
    // Twin deduplication: if multiple twins are present, count canonical problem once
    if (p.canonical) {
      if (seenCanonicals.has(p.canonical)) continue;
      seenCanonicals.add(p.canonical);
    }

    let bucketKey: string;
    if (p.rating === null || p.rating === undefined) {
      bucketKey = "Unrated";
    } else {
      // Clamp to [800, 3500] in steps of 100
      let rounded = Math.floor(p.rating / 100) * 100;
      if (rounded < 800) rounded = 800;
      if (rounded > 3500) rounded = 3500;
      bucketKey = String(rounded);
    }

    const b = bucketsMap.get(bucketKey);
    if (!b) continue;

    if (p.status === "solved_in_contest") {
      b.solvedInContest++;
      b.totalSolved++;
    } else if (p.status === "upsolved") {
      b.upsolved++;
      b.totalSolved++;
    } else if (p.status === "attempted") {
      b.attempted++;
    }
  }

  return Array.from(bucketsMap.values());
}

// ==========================================
// 3. Tag Strength Bars
// ==========================================
export interface TagStrength {
  tag: string;
  solved: number;
  upsolved: number;
  attempted: number;
  totalSolved: number;
  totalEncountered: number;
  solveRate: number; // 0..1
}

export function computeTagStrength(
  problems: ResponseProblem[]
): TagStrength[] {
  const map = new Map<string, { solved: number; upsolved: number; attempted: number; total: number }>();
  const seenCanonicalTags = new Set<string>();

  for (const p of problems) {
    const isSolvedInContest = p.status === "solved_in_contest";
    const isUpsolved = p.status === "upsolved";
    const isAttempted = p.status === "attempted";

    for (const tag of p.tags || []) {
      const canonicalTagKey = `${p.canonical || p.id}:${tag}`;
      if (seenCanonicalTags.has(canonicalTagKey)) continue;
      seenCanonicalTags.add(canonicalTagKey);

      let entry = map.get(tag);
      if (!entry) {
        entry = { solved: 0, upsolved: 0, attempted: 0, total: 0 };
        map.set(tag, entry);
      }

      entry.total++;
      if (isSolvedInContest) entry.solved++;
      else if (isUpsolved) entry.upsolved++;
      else if (isAttempted) entry.attempted++;
    }
  }

  const result: TagStrength[] = [];
  for (const [tag, data] of map.entries()) {
    const totalSolved = data.solved + data.upsolved;
    const solveRate = data.total > 0 ? totalSolved / data.total : 0;
    result.push({
      tag,
      solved: data.solved,
      upsolved: data.upsolved,
      attempted: data.attempted,
      totalSolved,
      totalEncountered: data.total,
      solveRate,
    });
  }

  // Sort descending by totalSolved, then solveRate desc, then tag asc
  return result.sort((a, b) => {
    if (b.totalSolved !== a.totalSolved) return b.totalSolved - a.totalSolved;
    if (b.solveRate !== a.solveRate) return b.solveRate - a.solveRate;
    return a.tag.localeCompare(b.tag);
  });
}

// ==========================================
// 4. Verdict Breakdown
// ==========================================
export interface VerdictItem {
  verdict: string;
  abbreviation: string;
  count: number;
  percentage: number; // 0..100
}

export interface VerdictBreakdown {
  items: VerdictItem[];
  totalSubmissions: number;
}

export function computeVerdictBreakdown(
  problems: ResponseProblem[],
  verdictCounts?: Record<string, number>
): VerdictBreakdown {
  const counts: Record<string, number> = {};

  if (verdictCounts && Object.keys(verdictCounts).length > 0) {
    for (const [k, v] of Object.entries(verdictCounts)) {
      counts[k] = (counts[k] || 0) + v;
    }
  } else {
    // Derive from problems
    let acCount = 0;
    for (const p of problems) {
      if (p.status === "solved_in_contest" || p.status === "upsolved") {
        acCount++;
      }
      if (p.fails) {
        for (const [v, c] of Object.entries(p.fails)) {
          counts[v] = (counts[v] || 0) + c;
        }
      }
    }
    if (acCount > 0) {
      counts["OK"] = acCount;
    }
  }

  const totalSubmissions = Object.values(counts).reduce((a, b) => a + b, 0);

  const items: VerdictItem[] = Object.entries(counts).map(([verdict, count]) => {
    const percentage = totalSubmissions > 0 ? Math.round((count / totalSubmissions) * 1000) / 10 : 0;
    const abbreviation = verdict === "OK" ? "AC" : VERDICT_ABBREVIATIONS[verdict] || verdict;
    return {
      verdict,
      abbreviation,
      count,
      percentage,
    };
  });

  // Sort AC first, then count desc
  items.sort((a, b) => {
    if (a.verdict === "OK" && b.verdict !== "OK") return -1;
    if (b.verdict === "OK" && a.verdict !== "OK") return 1;
    return b.count - a.count;
  });

  return { items, totalSubmissions };
}

// ==========================================
// 5. Activity Heatmap
// ==========================================
export interface HeatmapDay {
  date: string; // YYYY-MM-DD
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapData {
  days: HeatmapDay[];
  totalSubmissions: number;
  maxStreak: number;
  currentStreak: number;
}

export function getHeatmapLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

export function computeActivityHeatmap(
  activity?: Record<string, number>,
  problems?: ProblemWithContestContext[],
  daysCount = 365,
  endDate = new Date()
): HeatmapData {
  const countsMap = new Map<string, number>();

  if (activity && Object.keys(activity).length > 0) {
    for (const [d, c] of Object.entries(activity)) {
      countsMap.set(d, c);
    }
  } else if (problems) {
    // Fall back to problem dates
    for (const p of problems) {
      if (p.contestStart) {
        const d = p.contestStart.slice(0, 10);
        countsMap.set(d, (countsMap.get(d) || 0) + 1);
      }
    }
  }

  const days: HeatmapDay[] = [];
  let totalSubmissions = 0;
  let maxStreak = 0;
  let currentStreak = 0;
  let runningStreak = 0;

  // Generate sequence of days ending on endDate (UTC safe)
  const currentUtcEnd = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()));

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(currentUtcEnd.getTime() - i * 86400000);
    const dateStr = d.toISOString().slice(0, 10);
    const count = countsMap.get(dateStr) || 0;
    const level = getHeatmapLevel(count);

    totalSubmissions += count;

    if (count > 0) {
      runningStreak++;
      if (runningStreak > maxStreak) maxStreak = runningStreak;
    } else {
      runningStreak = 0;
    }

    days.push({
      date: dateStr,
      count,
      level,
    });
  }

  // Calculate current streak from the end backwards
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) {
      currentStreak++;
    } else {
      // If today has 0 submissions, check if yesterday had a streak
      if (i === days.length - 1) continue;
      break;
    }
  }

  return {
    days,
    totalSubmissions,
    maxStreak,
    currentStreak,
  };
}

// ==========================================
// 6. Performance by Problem Position
// ==========================================
export interface PositionPerformance {
  positionKey: string; // "A", "B", "C", "D", "E", "F+"
  positionIndex: number; // 1, 2, 3, 4, 5, 6
  totalEncountered: number;
  solvedInContest: number;
  upsolved: number;
  totalSolved: number;
  solveRate: number; // 0..1
  medianTimeToSolveSec: number | null;
  averageTimeToSolveSec: number | null;
}

export function computePositionPerformance(
  contests: ResponseContest[]
): PositionPerformance[] {
  const positions: Array<{ key: string; index: number; filter: (idx: string) => boolean }> = [
    { key: "A", index: 1, filter: (i) => /^A\d*$/i.test(i) },
    { key: "B", index: 2, filter: (i) => /^B\d*$/i.test(i) },
    { key: "C", index: 3, filter: (i) => /^C\d*$/i.test(i) },
    { key: "D", index: 4, filter: (i) => /^D\d*$/i.test(i) },
    { key: "E", index: 5, filter: (i) => /^E\d*$/i.test(i) },
    { key: "F+", index: 6, filter: (i) => /^[F-Z]\d*$/i.test(i) },
  ];

  return positions.map((pos) => {
    let totalEncountered = 0;
    let solvedInContest = 0;
    let upsolved = 0;
    const solveTimes: number[] = [];

    const seenCanonicals = new Set<string>();

    for (const c of contests) {
      for (const p of c.problems) {
        if (!pos.filter(p.index)) continue;

        if (p.canonical) {
          if (seenCanonicals.has(p.canonical)) continue;
          seenCanonicals.add(p.canonical);
        }

        totalEncountered++;

        if (p.status === "solved_in_contest") {
          solvedInContest++;
          if (p.solvedAtSec !== null && p.solvedAtSec !== undefined && p.solvedAtSec > 0) {
            solveTimes.push(p.solvedAtSec);
          }
        } else if (p.status === "upsolved") {
          upsolved++;
        }
      }
    }

    const totalSolved = solvedInContest + upsolved;
    const solveRate = totalEncountered > 0 ? totalSolved / totalEncountered : 0;

    let medianTimeToSolveSec: number | null = null;
    let averageTimeToSolveSec: number | null = null;

    if (solveTimes.length > 0) {
      solveTimes.sort((a, b) => a - b);
      const mid = Math.floor(solveTimes.length / 2);
      medianTimeToSolveSec =
        solveTimes.length % 2 === 0
          ? Math.round((solveTimes[mid - 1] + solveTimes[mid]) / 2)
          : solveTimes[mid];

      const sum = solveTimes.reduce((a, b) => a + b, 0);
      averageTimeToSolveSec = Math.round(sum / solveTimes.length);
    }

    return {
      positionKey: pos.key,
      positionIndex: pos.index,
      totalEncountered,
      solvedInContest,
      upsolved,
      totalSolved,
      solveRate,
      medianTimeToSolveSec,
      averageTimeToSolveSec,
    };
  });
}
