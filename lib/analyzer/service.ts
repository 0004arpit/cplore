import "server-only";
import { after } from "next/server";
import { parseHandle } from "@/lib/providers/codeforces/handle";
import { getAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, acquireGlobalThrottle } from "@/lib/ratelimit";
import { serverLRU } from "@/lib/analyzer/lru";
import { isFreshFetchedAt } from "@/lib/analyzer/freshness";
import { fetchAllPages } from "@/lib/supabase/paging";
import { isCodeforcesEnabled } from "@/lib/flags";
import { selectReusableRating } from "@/lib/analyzer/rating-reuse";
import {
  cfFetch,
  CodeforcesUserNotFoundError,
  CODEFORCES_DISABLED_MESSAGE,
  classifyApiError,
  logServerError,
} from "@/lib/providers/codeforces/client";
import {
  foldSubmissions,
  FoldState,
  ProblemStats,
  RawSubmission,
  ContestLookup,
  ProblemLookup,
} from "@/lib/providers/codeforces/fold";
import {
  deriveDisplayHandle,
  deriveRatings,
  shouldRefreshRating,
} from "@/lib/providers/codeforces/derivations";
import { buildAnalyzerResponse, AnalyzerResponse } from "@/lib/providers/codeforces/classify";
import {
  NormalizedContest,
  NormalizedProblem,
  UserProfile,
  UserRatingChange,
} from "@/lib/providers/types";
import {
  toCompactPayload,
  CompactAnalyzerPayload,
  Phase2Payload,
  CompactRatingPoint,
} from "@/lib/analyzer/compact";

function formatCompactRatingHistory(
  history: UserRatingChange[] | null | undefined
): CompactRatingPoint[] | undefined {
  if (!history || !Array.isArray(history) || history.length === 0) return undefined;
  return history.map((r) => ({
    cId: r.contestId,
    name: r.contestName,
    time: r.ratingUpdateTimeSeconds,
    oldR: r.oldRating,
    newR: r.newRating,
  }));
}

async function getCatalogForContests(
  admin: ReturnType<typeof getAdminClient>,
  contestIds: string[]
): Promise<{
  allContests: NormalizedContest[];
  allProblems: NormalizedProblem[];
}> {
  if (contestIds.length === 0) {
    return { allContests: [], allProblems: [] };
  }

  const tCatStart = performance.now();
  const CHUNK_SIZE = 75;
  const chunks: string[][] = [];
  for (let i = 0; i < contestIds.length; i += CHUNK_SIZE) {
    chunks.push(contestIds.slice(i, i + CHUNK_SIZE));
  }

  // Each chunk is paged with a stable order: 75 large ICPC-style rounds can exceed
  // PostgREST's 1000-row cap (the old .limit(2000) did not lift that cap).
  const durations: number[] = [];
  const timed = async <T,>(load: () => Promise<T[]>): Promise<T[]> => {
    const tStart = performance.now();
    const rows = await load();
    durations.push(Math.round(performance.now() - tStart));
    return rows;
  };

  const contestPromises = chunks.map((chunk) =>
    timed(() =>
      fetchAllPages<NormalizedContest>((from, to) =>
        admin
          .from("contests")
          .select("*")
          .in("id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
      )
    )
  );

  const problemPromises = chunks.map((chunk) =>
    timed(() =>
      fetchAllPages<NormalizedProblem>((from, to) =>
        admin
          .from("problems")
          .select("*")
          .in("contest_id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
      )
    )
  );

  const [contestResults, problemResults] = await Promise.all([
    Promise.all(contestPromises),
    Promise.all(problemPromises),
  ]);

  const totalCatalogMs = Math.round(performance.now() - tCatStart);
  const rawContests = contestResults.flat();
  const rawProblems = problemResults.flat();

  console.log(`[CATALOG_METRICS]`, JSON.stringify({
    cacheHit: false,
    roundTrips: chunks.length * 2,
    durations,
    totalCatalogMs,
    contestsCount: rawContests.length,
    problemsCount: rawProblems.length,
  }));

  const allContests: NormalizedContest[] = rawContests.map((c) => ({
    id: c.id,
    platform: c.platform,
    name: c.name,
    type: c.type,
    division: c.division,
    phase: c.phase,
    start_time: c.start_time,
    duration_seconds: c.duration_seconds,
    url: c.url,
    revision: c.revision,
    updated_at: c.updated_at,
  }));

  const allProblems: NormalizedProblem[] = rawProblems
    .map((p) => ({
      id: p.id,
      platform: p.platform,
      contest_id: p.contest_id,
      problem_index: p.problem_index,
      position: p.position,
      name: p.name,
      rating: p.rating,
      tags: p.tags,
      solved_count: p.solved_count,
      contest_start: p.contest_start,
      division: p.division,
      canonical_id: p.canonical_id,
      url: p.url,
      updated_at: p.updated_at,
    }))
    .sort((a, b) => a.position - b.position);

  return { allContests, allProblems };
}

let cachedCatalogVersion: { version: string; cachedAt: number } | null = null;

async function getCatalogueVersion(admin: ReturnType<typeof getAdminClient>): Promise<string> {
  const now = Date.now();
  if (cachedCatalogVersion && now - cachedCatalogVersion.cachedAt < 5_000) {
    return cachedCatalogVersion.version;
  }

  try {
    const { data } = await admin
      .from("sync_state")
      .select("updated_at")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const version = data?.updated_at || "1";
    cachedCatalogVersion = { version, cachedAt: now };
    return version;
  } catch {
    return "1";
  }
}

export interface Phase1Context {
  rawHandle: string;
  normalizedHandle: string;
  displayHandle: string;
  cachedRow: any;
  shouldRefresh: boolean;
  isFullRebuild: boolean;
  baseFoldState: FoldState;
  newSubmissions: RawSubmission[];
  persisted: FoldState;
  full: FoldState;
  allContests: NormalizedContest[];
  allProblems: NormalizedProblem[];
  now: number;
}

export type Phase1Result =
  | {
      success: true;
      isFresh: true;
      data: AnalyzerResponse;
      compact: CompactAnalyzerPayload;
      /** Server-only fold stats (canonical_id -> ProblemStats); never sent to the browser. */
      stats: Record<string, ProblemStats>;
    }
  | {
      success: true;
      isFresh: false;
      data: AnalyzerResponse;
      compact: CompactAnalyzerPayload;
      /** Server-only fold stats (canonical_id -> ProblemStats); never sent to the browser. */
      stats: Record<string, ProblemStats>;
      phase1Context: Phase1Context;
    }
  | {
      success: false;
      status: number;
      error: string;
      message: string;
    };

export type Phase2ServiceResult =
  | {
      success: true;
      data: Phase2Payload;
    }
  | {
      success: false;
      error: string;
      message: string;
      /** HTTP status for the standalone Phase 2 route (e.g. 429 when rate limited). */
      status?: number;
    };

export type AnalyzerResult =
  | { success: true; data: AnalyzerResponse }
  | { success: false; status: number; error: string; message: string };

/**
 * Phase 1 Delivery:
 * Executes as soon as user.status returns, providing the complete contest and problem matrix.
 * Persisting to handle_cache is deferred until Phase 2 succeeds.
 */
export async function fetchAnalyzerPhase1(
  rawHandle: string,
  ip = "127.0.0.1"
): Promise<Phase1Result> {
  const parsed = parseHandle(rawHandle);
  if (!parsed.valid) {
    return {
      success: false,
      status: 400,
      error: "bad_request",
      message: parsed.error || "Invalid Codeforces handle.",
    };
  }

  // Kill-switch: no Codeforces data at all (live or cached) while off.
  if (!isCodeforcesEnabled()) {
    return {
      success: false,
      status: 503,
      error: "codeforces_unavailable",
      message: CODEFORCES_DISABLED_MESSAGE,
    };
  }

  const normalizedHandle = parsed.normalized;

  // Setup internal 50s deadline using AbortController
  const abortController = new AbortController();
  const deadlineTimeout = setTimeout(() => {
    abortController.abort();
  }, 50_000);

  try {
    const admin = getAdminClient();

    // Parallel cached rate limit check (60/min) and handle_cache DB read
    const [cachedRowResult, cachedRateLimit] = await Promise.all([
      admin
        .from("handle_cache")
        .select("*")
        .eq("platform", "codeforces")
        .eq("handle", normalizedHandle)
        .maybeSingle(),
      checkRateLimit(ip, true),
    ]);

    const cachedRow = cachedRowResult.data;
    if (cachedRowResult.error) {
      console.error("Cache read error:", cachedRowResult.error.message);
    }

    const now = Date.now();
    const fetchedAt = cachedRow?.fetched_at ? new Date(cachedRow.fetched_at).getTime() : 0;
    const isFresh = now - fetchedAt < 10 * 60 * 1000; // < 10 minutes

    // Negative cache: not_found and fresh -> 404 with ZERO Codeforces calls
    if (cachedRow?.not_found && isFresh) {
      clearTimeout(deadlineTimeout);
      return {
        success: false,
        status: 404,
        error: "not_found",
        message: "Codeforces user not found.",
      };
    }

    const isCachedRead = Boolean(cachedRow && !cachedRow.not_found && isFresh);

    // Fresh cache read: return immediately with ZERO Codeforces calls
    if (isCachedRead) {
      if (!cachedRateLimit.success) {
        clearTimeout(deadlineTimeout);
        return {
          success: false,
          status: 429,
          error: "rate_limited",
          message: "Too many requests. Please try again shortly.",
        };
      }

      // Check Server LRU cache keyed by (handle, fetched_at, catalog_version)
      const catalogVersion = await getCatalogueVersion(admin);
      const lruKey = serverLRU.makeKey(normalizedHandle, cachedRow.fetched_at, catalogVersion);
      const lruHit = serverLRU.get(lruKey, now);

      if (lruHit) {
        clearTimeout(deadlineTimeout);
        const compact = toCompactPayload(lruHit, fetchedAt);
        compact.phase2Status = "warm";
        if (cachedRow.rating_history) {
          compact.ratingHistory = formatCompactRatingHistory(cachedRow.rating_history as UserRatingChange[]);
        }
        return { success: true, isFresh: true, data: lruHit, compact, stats: cachedRow.stats ?? {} };
      }

      // LRU miss: load scoped catalog for attended contests, build response, and store in LRU
      const contestIds = Object.keys(cachedRow.attended ?? {});
      const { allContests, allProblems } = await getCatalogForContests(admin, contestIds);
      const ageMinutes = Math.floor((now - fetchedAt) / 60000);
      const foldState: FoldState = {
        attended: cachedRow.attended ?? {},
        stats: cachedRow.stats ?? {},
        last_submission_id: cachedRow.last_submission_id,
      };

      const profile: UserProfile | null = cachedRow.profile ?? null;
      const ratingHistory: UserRatingChange[] | null = cachedRow.rating_history ?? null;

      const response = buildAnalyzerResponse(
        normalizedHandle,
        cachedRow.display_handle || normalizedHandle,
        ageMinutes,
        profile,
        ratingHistory,
        foldState,
        allContests,
        allProblems
      );

      serverLRU.set(lruKey, response, fetchedAt);
      clearTimeout(deadlineTimeout);
      const compact = toCompactPayload(response, fetchedAt);
      compact.phase2Status = "warm";
      if (cachedRow.rating_history) {
        compact.ratingHistory = formatCompactRatingHistory(cachedRow.rating_history as UserRatingChange[]);
      }
      return { success: true, isFresh: true, data: response, compact, stats: foldState.stats };
    }

    // Uncached / Stale -> Charge uncached rate limit bucket (5/min) before CF calls
    const uncachedRateLimit = await checkRateLimit(ip, false);
    if (!uncachedRateLimit.success) {
      clearTimeout(deadlineTimeout);
      return {
        success: false,
        status: 429,
        error: "rate_limited",
        message: "Too many requests. Please try again shortly.",
      };
    }

    // Submission history fetch (Phase 1: user.status is called FIRST)
    const fullRebuiltAt = cachedRow?.full_rebuilt_at
      ? new Date(cachedRow.full_rebuilt_at).getTime()
      : 0;
    const isFullRebuild = !cachedRow || now - fullRebuiltAt >= 7 * 24 * 60 * 60 * 1000;

    let newSubmissions: RawSubmission[] = [];
    const baseFoldState: FoldState = isFullRebuild
      ? { attended: {}, stats: {}, last_submission_id: null }
      : {
          attended: cachedRow.attended ?? {},
          stats: cachedRow.stats ?? {},
          last_submission_id: cachedRow.last_submission_id ?? null,
        };

    try {
      if (isFullRebuild || baseFoldState.last_submission_id === null) {
        const allSubs = await cfFetch<RawSubmission[]>(
          `https://codeforces.com/api/user.status?handle=${encodeURIComponent(normalizedHandle)}&from=1&count=50000`,
          { signal: abortController.signal }
        );
        newSubmissions = allSubs ?? [];
      } else {
        let from = 1;
        const count = 1000;
        let hitCursor = false;

        while (!hitCursor && from <= 50000) {
          const page = await cfFetch<RawSubmission[]>(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(normalizedHandle)}&from=${from}&count=${count}`,
            { signal: abortController.signal }
          );

          if (!page || page.length === 0) break;

          for (const sub of page) {
            if (sub.id <= baseFoldState.last_submission_id!) {
              hitCursor = true;
              break;
            }
            newSubmissions.push(sub);
          }

          if (page.length < count) break;
          from += count;
        }
      }
    } catch (err: unknown) {
      if (err instanceof CodeforcesUserNotFoundError) {
        const { error: negErr } = await admin.from("handle_cache").upsert({
          platform: "codeforces",
          handle: normalizedHandle,
          display_handle: normalizedHandle,
          not_found: true,
          fetched_at: new Date().toISOString(),
        });
        if (negErr) console.error("handle_cache negative-cache write failed:", negErr.message);

        clearTimeout(deadlineTimeout);
        return {
          success: false,
          status: 404,
          error: "not_found",
          message: "Codeforces user not found.",
        };
      }
      throw err;
    }

    // Load scoped catalog of contests and problems for this handle (Fix 3b)
    const neededContestIds = new Set<string>();
    for (const sub of newSubmissions) {
      if (sub.contestId) {
        neededContestIds.add(`cf:${sub.contestId}`);
      }
    }
    for (const cId of Object.keys(baseFoldState.attended)) {
      neededContestIds.add(cId);
    }

    const { allContests, allProblems } = await getCatalogForContests(
      admin,
      Array.from(neededContestIds)
    );

    const contestProblemCounts = new Set<string>();
    for (const p of allProblems) {
      contestProblemCounts.add(p.contest_id);
    }

    const contestsMap = new Map<string, ContestLookup>();
    for (const c of allContests) {
      contestsMap.set(c.id, {
        id: c.id,
        phase: c.phase,
        start_time: c.start_time,
        has_problems: contestProblemCounts.has(c.id),
      });
    }

    const problemsMap = new Map<string, ProblemLookup>();
    for (const p of allProblems) {
      problemsMap.set(p.id, { id: p.id, canonical_id: p.canonical_id });
    }

    const tFoldStart = performance.now();
    // Fold submissions (Phase 1)
    const { persisted, full } = foldSubmissions(
      baseFoldState,
      newSubmissions,
      contestsMap,
      problemsMap,
      now
    );
    const foldMs = Math.round(performance.now() - tFoldStart);

    const tClassifyStart = performance.now();
    const displayHandle = deriveDisplayHandle(
      newSubmissions.length > 0 ? newSubmissions : null,
      null,
      cachedRow?.display_handle || rawHandle
    );

    const shouldRefresh = shouldRefreshRating(cachedRow?.info_fetched_at, now);

    // Initial Phase 1 profile with rating fields null (awaiting Phase 2)
    const phase1Profile: UserProfile = {
      handle: normalizedHandle,
      displayHandle,
      rank: null,
      maxRank: null,
      rating: null,
      maxRating: null,
    };

    const phase1Response = buildAnalyzerResponse(
      normalizedHandle,
      displayHandle,
      0, // fresh fetch
      phase1Profile,
      null, // ratingHistory pending in Phase 2
      full,
      allContests,
      allProblems
    );

    const compact = toCompactPayload(phase1Response, now);
    compact.phase2Status = "pending";

    // Populate activity heatmap dates and verdict breakdown from submissions
    if (newSubmissions.length > 0) {
      const activity: Record<string, number> = {};
      const verdictCounts: Record<string, number> = {};
      for (const s of newSubmissions) {
        if (s.creationTimeSeconds) {
          const d = new Date(s.creationTimeSeconds * 1000).toISOString().slice(0, 10);
          activity[d] = (activity[d] || 0) + 1;
        }
        if (s.verdict) {
          verdictCounts[s.verdict] = (verdictCounts[s.verdict] || 0) + 1;
        }
      }
      compact.activity = activity;
      compact.verdictCounts = verdictCounts;
    }
    const classifyCompactMs = Math.round(performance.now() - tClassifyStart);

    console.log(`[STAGE_METRICS]`, JSON.stringify({
      stage: "phase1_compute",
      foldMs,
      classifyCompactMs,
      submissionsCount: newSubmissions.length,
      contestsCount: compact.contests.length,
    }));

    clearTimeout(deadlineTimeout);

    return {
      success: true,
      isFresh: false,
      data: phase1Response,
      compact,
      stats: full.stats,
      phase1Context: {
        rawHandle,
        normalizedHandle,
        displayHandle,
        cachedRow,
        shouldRefresh,
        isFullRebuild,
        baseFoldState,
        newSubmissions,
        persisted,
        full,
        allContests,
        allProblems,
        now,
      },
    };
  } catch (err: unknown) {
    clearTimeout(deadlineTimeout);
    logServerError(err);
    const classified = classifyApiError(err);
    return {
      success: false,
      status: classified.status,
      error: classified.body.error,
      message: classified.body.message,
    };
  }
}

/**
 * Phase 2 Delivery:
 * Calls user.rating after Phase 1 has completed/rendered.
 * Persists to handle_cache ONLY after both calls succeed.
 * If user.rating fails, implements Option A: returns failure without writing to cache.
 */
export async function fetchAnalyzerPhase2(
  rawHandle: string,
  phase1Context?: Phase1Context,
  ip = "127.0.0.1"
): Promise<Phase2ServiceResult> {
  const parsed = parseHandle(rawHandle);
  if (!parsed.valid) {
    return {
      success: false,
      error: "bad_request",
      message: parsed.error || "Invalid handle.",
    };
  }

  if (!isCodeforcesEnabled()) {
    return {
      success: false,
      error: "codeforces_unavailable",
      message: CODEFORCES_DISABLED_MESSAGE,
      status: 503,
    };
  }

  const normalizedHandle = parsed.normalized;
  const admin = getAdminClient();

  // Standalone retry from /api/cf/[handle]/phase2 (no Phase 1 context).
  // Serve cached rating data only while the row is fresh (< 10 minutes).
  // Charge the per-IP cached or uncached bucket before any work.
  if (!phase1Context) {
    let row: {
      fetched_at?: string | null;
      profile?: UserProfile | null;
      rating_history?: UserRatingChange[] | null;
    } | null = null;
    try {
      const { data } = await admin
        .from("handle_cache")
        .select("fetched_at, profile, rating_history, not_found")
        .eq("platform", "codeforces")
        .eq("handle", normalizedHandle)
        .maybeSingle();
      row = data && !data.not_found ? data : null;
    } catch {
      row = null;
    }

    const now = Date.now();
    const servableFromCache = Boolean(
      row && row.rating_history && row.profile && isFreshFetchedAt(row.fetched_at, now)
    );

    const rl = await checkRateLimit(ip, servableFromCache);
    if (!rl.success) {
      return {
        success: false,
        error: "rate_limited",
        message: "Too many requests. Please try again shortly.",
        status: 429,
      };
    }

    if (servableFromCache && row?.profile && row.rating_history) {
      const ratingChanges: Record<string, number> = {};
      for (const r of row.rating_history) {
        ratingChanges[`cf:${r.contestId}`] = r.newRating - r.oldRating;
      }
      return {
        success: true,
        data: {
          profile: {
            rating: row.profile.rating ?? null,
            maxRating: row.profile.maxRating ?? null,
            rank: row.profile.rank ?? null,
            maxRank: row.profile.maxRank ?? null,
          },
          ratingChanges,
          ratingHistory: formatCompactRatingHistory(row.rating_history),
        },
      };
    }
  }

  try {
    // Reuse the cached user.rating while it is under 6 hours old (shouldRefresh is
    // computed in Phase 1 from info_fetched_at); otherwise make the second call.
    const reusable = phase1Context
      ? selectReusableRating(phase1Context.cachedRow, phase1Context.shouldRefresh)
      : null;

    let ratingHistory: UserRatingChange[];
    let infoFetchedAtIso: string | null = null;
    if (reusable) {
      ratingHistory = reusable.ratingHistory;
      infoFetchedAtIso = reusable.infoFetchedAt;
      console.log(`[STAGE_METRICS]`, JSON.stringify({ stage: "user_rating", reused: true }));
    } else {
      // Outbound call: cfFetch automatically enforces >= 2.1s throttle gap
      const tRatingStart = Date.now();
      const ratings = await cfFetch<UserRatingChange[]>(
        `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(normalizedHandle)}`
      );
      const tRatingEnd = Date.now();
      console.log(`[STAGE_METRICS]`, JSON.stringify({
        stage: "user_rating",
        reused: false,
        ratingStart: tRatingStart,
        ratingEnd: tRatingEnd,
        ratingMs: tRatingEnd - tRatingStart,
      }));
      ratingHistory = ratings ?? [];
    }

    const { rating, maxRating } = deriveRatings(ratingHistory);

    const ratingChanges: Record<string, number> = {};
    for (const r of ratingHistory) {
      ratingChanges[`cf:${r.contestId}`] = r.newRating - r.oldRating;
    }

    const profile = {
      rating,
      maxRating,
      rank: null,
      maxRank: null,
    };

    // Owner Decision: Persist to handle_cache ONLY after both calls succeed!
    if (phase1Context) {
      const nowIso = new Date(phase1Context.now).toISOString();
      const fullProfile: UserProfile = {
        handle: phase1Context.normalizedHandle,
        displayHandle: phase1Context.displayHandle,
        rating,
        maxRating,
        rank: null,
        maxRank: null,
      };

      const writeData = {
        platform: "codeforces",
        handle: phase1Context.normalizedHandle,
        display_handle: phase1Context.displayHandle,
        not_found: false,
        profile: fullProfile,
        rating_history: ratingHistory,
        // A reused rating keeps its original fetch time, or the 6-hour rule never fires.
        info_fetched_at: infoFetchedAtIso ?? nowIso,
        attended: phase1Context.persisted.attended,
        stats: phase1Context.persisted.stats,
        last_submission_id: phase1Context.persisted.last_submission_id,
        fetched_at: nowIso,
        full_rebuilt_at: phase1Context.isFullRebuild
          ? nowIso
          : phase1Context.cachedRow?.full_rebuilt_at ?? nowIso,
      };

      const writeTask = async () => {
        const tWriteStart = performance.now();
        try {
          // supabase-js reports failures in { error } instead of throwing: a silent
          // failure here would make every later lookup of this handle a cold fetch.
          const { error: writeErr } = await admin.from("handle_cache").upsert(writeData);
          if (writeErr) {
            console.error("handle_cache write failed:", writeErr.message);
            return;
          }
          console.log(`[STAGE_METRICS]`, JSON.stringify({
            stage: "handle_cache_write",
            writeMs: Math.round(performance.now() - tWriteStart),
            blocksResponse: false,
          }));
        } catch (writeErr) {
          console.error(
            "handle_cache write failed:",
            writeErr instanceof Error ? writeErr.message : String(writeErr)
          );
        }
      };

      try {
        after(writeTask);
      } catch {
        await writeTask();
      }

      // Populate Server LRU
      const response = buildAnalyzerResponse(
        phase1Context.normalizedHandle,
        phase1Context.displayHandle,
        0,
        fullProfile,
        ratingHistory,
        phase1Context.full,
        phase1Context.allContests,
        phase1Context.allProblems
      );
      const catalogVersion = await getCatalogueVersion(admin);
      const lruKey = serverLRU.makeKey(phase1Context.normalizedHandle, nowIso, catalogVersion);
      serverLRU.set(lruKey, response, phase1Context.now);
    }

    return {
      success: true,
      data: {
        profile,
        ratingChanges,
        ratingHistory: formatCompactRatingHistory(ratingHistory),
      },
    };
  } catch (err: unknown) {
    logServerError(err);
    // Option A: If second call fails, do NOT write partial data to handle_cache!
    return {
      success: false,
      error: "codeforces_unavailable",
      message: "Rating data unavailable: Codeforces did not respond.",
    };
  }
}

/**
 * Unified fetchAnalyzerData:
 * Executes Phase 1, then Phase 2, and returns merged AnalyzerResponse.
 * Used for warm cache reads, JSON API routes, and testing.
 */
export async function fetchAnalyzerData(
  rawHandle: string,
  ip = "127.0.0.1"
): Promise<AnalyzerResult> {
  const p1 = await fetchAnalyzerPhase1(rawHandle, ip);
  if (!p1.success) {
    return {
      success: false,
      status: p1.status,
      error: p1.error,
      message: p1.message,
    };
  }

  if (p1.isFresh) {
    return { success: true, data: p1.data };
  }

  // Cold lookup: execute Phase 2
  const p2 = await fetchAnalyzerPhase2(rawHandle, p1.phase1Context, ip);
  if (!p2.success) {
    // Option A: return Phase 1 data with rating null
    return { success: true, data: p1.data };
  }

  // Merge Phase 2 into Phase 1 response
  const mergedProfile: UserProfile = {
    handle: p1.phase1Context.normalizedHandle,
    displayHandle: p1.phase1Context.displayHandle,
    rating: p2.data.profile.rating,
    maxRating: p2.data.profile.maxRating,
    rank: p2.data.profile.rank,
    maxRank: p2.data.profile.maxRank,
  };

  const mergedResponse = buildAnalyzerResponse(
    p1.phase1Context.normalizedHandle,
    p1.phase1Context.displayHandle,
    0,
    mergedProfile,
    null,
    p1.phase1Context.full,
    p1.phase1Context.allContests,
    p1.phase1Context.allProblems
  );

  for (const c of mergedResponse.contests) {
    if (p2.data.ratingChanges[c.id] !== undefined) {
      c.ratingChange = p2.data.ratingChanges[c.id];
    }
  }

  return { success: true, data: mergedResponse };
}
