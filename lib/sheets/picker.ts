import crypto from "crypto";

export interface SheetFilters {
  rating_min?: number;
  rating_max?: number;
  max_age_years?: number;
  tags?: string[];
  tag_mode?: "any" | "all";
  solved_min?: number;
  solved_max?: number;
}

export interface CandidateProblem {
  id: string; // e.g. "1900A"
  canonical_id: string;
  rating?: number | null;
  tags?: string[];
  solved_count?: number;
  contest_start?: string | null; // ISO timestamp
}

export interface LoosenedLadderResult {
  loosenedFilters: SheetFilters;
  stepsTaken: string[];
  pool: CandidateProblem[];
  shortBy: number;
}

/**
 * Creates a deterministic 32-bit PRNG from a seed string.
 * Mulberry32 algorithm.
 */
export function createDeterministicPrng(seedStr: string): () => number {
  const hash = crypto.createHash("sha256").update(seedStr).digest("hex");
  // Take first 8 hex characters as 32-bit unsigned integer
  let state = parseInt(hash.slice(0, 8), 16) >>> 0;

  return function next(): number {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically shuffles an array in-place using Fisher-Yates and the seeded PRNG.
 */
export function seededShuffle<T>(array: T[], seedStr: string): T[] {
  const prng = createDeterministicPrng(seedStr);
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(prng() * (i + 1));
    const temp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = temp;
  }
  return shuffled;
}

/**
 * Evaluates whether a candidate problem matches the active filter criteria.
 */
export function matchesFilters(
  problem: CandidateProblem,
  filters: SheetFilters,
  referenceNowMs: number = Date.now()
): boolean {
  // 1. Rating check: when rating filter is set, unrated problems are strictly excluded
  if (filters.rating_min !== undefined || filters.rating_max !== undefined) {
    if (problem.rating === null || problem.rating === undefined) {
      return false;
    }
    if (filters.rating_min !== undefined && problem.rating < filters.rating_min) {
      return false;
    }
    if (filters.rating_max !== undefined && problem.rating > filters.rating_max) {
      return false;
    }
  }

  // 2. Solved count check
  if (filters.solved_min !== undefined) {
    if ((problem.solved_count ?? 0) < filters.solved_min) return false;
  }
  if (filters.solved_max !== undefined) {
    if ((problem.solved_count ?? 0) > filters.solved_max) return false;
  }

  // 3. Max age check (years from contest_start to now)
  if (filters.max_age_years !== undefined && problem.contest_start) {
    const startMs = new Date(problem.contest_start).getTime();
    const maxAgeMs = filters.max_age_years * 365.25 * 24 * 60 * 60 * 1000;
    if (referenceNowMs - startMs > maxAgeMs) {
      return false;
    }
  }

  // 4. Tags check (any | all)
  if (filters.tags && filters.tags.length > 0) {
    const probTags = new Set((problem.tags || []).map((t) => t.toLowerCase()));
    if (filters.tag_mode === "all") {
      const hasAll = filters.tags.every((t) => probTags.has(t.toLowerCase()));
      if (!hasAll) return false;
    } else {
      // Default: any
      const hasAny = filters.tags.some((t) => probTags.has(t.toLowerCase()));
      if (!hasAny) return false;
    }
  }

  return true;
}

/**
 * Filters the problem catalogue, excluding:
 * - Solved canonical IDs
 * - Canonical IDs already given in this sheet
 * - Canonical IDs swapped in this sheet
 */
export function filterCandidates(
  allProblems: CandidateProblem[],
  filters: SheetFilters,
  excludedCanonicalIds: Set<string>,
  nowMs: number = Date.now()
): CandidateProblem[] {
  return allProblems.filter((p) => {
    if (excludedCanonicalIds.has(p.canonical_id)) return false;
    return matchesFilters(p, filters, nowMs);
  });
}

/**
 * Applies the Loosening Ladder cumulatively until candidate pool >= problems_per_day,
 * or all 6 steps are exhausted.
 */
export function applyLooseningLadder(
  allProblems: CandidateProblem[],
  initialFilters: SheetFilters,
  targetCount: number,
  excludedCanonicalIds: Set<string>,
  nowMs: number = Date.now()
): LoosenedLadderResult {
  let currentFilters: SheetFilters = { ...initialFilters };
  const stepsTaken: string[] = [];

  let pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
  if (pool.length >= targetCount) {
    return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
  }

  // Step 1: solved_min halved (round down); solved_max doubled (if set)
  if (currentFilters.solved_min !== undefined || currentFilters.solved_max !== undefined) {
    stepsTaken.push("step_1_solved_counts");
    currentFilters = {
      ...currentFilters,
      solved_min:
        currentFilters.solved_min !== undefined
          ? Math.floor(currentFilters.solved_min / 2)
          : undefined,
      solved_max:
        currentFilters.solved_max !== undefined
          ? currentFilters.solved_max * 2
          : undefined,
    };
    pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
    if (pool.length >= targetCount) {
      return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
    }
  }

  // Step 2: rating range widened by 100 each side
  if (initialFilters.rating_min !== undefined || initialFilters.rating_max !== undefined) {
    stepsTaken.push("step_2_rating_100");
    currentFilters = {
      ...currentFilters,
      rating_min:
        initialFilters.rating_min !== undefined
          ? Math.max(800, initialFilters.rating_min - 100)
          : undefined,
      rating_max:
        initialFilters.rating_max !== undefined
          ? Math.min(3500, initialFilters.rating_max + 100)
          : undefined,
    };
    pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
    if (pool.length >= targetCount) {
      return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
    }
  }

  // Step 3: rating range widened by 200 each side
  if (initialFilters.rating_min !== undefined || initialFilters.rating_max !== undefined) {
    stepsTaken.push("step_3_rating_200");
    currentFilters = {
      ...currentFilters,
      rating_min:
        initialFilters.rating_min !== undefined
          ? Math.max(800, initialFilters.rating_min - 200)
          : undefined,
      rating_max:
        initialFilters.rating_max !== undefined
          ? Math.min(3500, initialFilters.rating_max + 200)
          : undefined,
    };
    pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
    if (pool.length >= targetCount) {
      return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
    }
  }

  // Step 4: max_age_years + 1, then + 2, then + 3
  if (initialFilters.max_age_years !== undefined) {
    for (let ageInc = 1; ageInc <= 3; ageInc++) {
      stepsTaken.push(`step_4_age_plus_${ageInc}`);
      currentFilters = {
        ...currentFilters,
        max_age_years: initialFilters.max_age_years + ageInc,
      };
      pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
      if (pool.length >= targetCount) {
        return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
      }
    }
  }

  // Step 5: tag_mode all -> any
  if (currentFilters.tag_mode === "all") {
    stepsTaken.push("step_5_tag_mode_any");
    currentFilters = {
      ...currentFilters,
      tag_mode: "any",
    };
    pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
    if (pool.length >= targetCount) {
      return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
    }
  }

  // Step 6: rating range widened by 300 each side
  if (initialFilters.rating_min !== undefined || initialFilters.rating_max !== undefined) {
    stepsTaken.push("step_6_rating_300");
    currentFilters = {
      ...currentFilters,
      rating_min:
        initialFilters.rating_min !== undefined
          ? Math.max(800, initialFilters.rating_min - 300)
          : undefined,
      rating_max:
        initialFilters.rating_max !== undefined
          ? Math.min(3500, initialFilters.rating_max + 300)
          : undefined,
    };
    pool = filterCandidates(allProblems, currentFilters, excludedCanonicalIds, nowMs);
    if (pool.length >= targetCount) {
      return { loosenedFilters: currentFilters, stepsTaken, pool, shortBy: 0 };
    }
  }

  const shortBy = Math.max(0, targetCount - pool.length);
  return {
    loosenedFilters: currentFilters,
    stepsTaken,
    pool,
    shortBy,
  };
}
