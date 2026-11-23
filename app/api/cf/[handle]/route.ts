import { NextRequest, NextResponse } from "next/server";
import { parseHandle } from "@/lib/providers/codeforces/handle";
import { getAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, acquireGlobalThrottle } from "@/lib/ratelimit";
import {
  cfFetch,
  CodeforcesUnavailableError,
  CodeforcesUserNotFoundError,
  classifyApiError,
  logServerError,
} from "@/lib/providers/codeforces/client";
import {
  foldSubmissions,
  FoldState,
  RawSubmission,
  ContestLookup,
  ProblemLookup,
} from "@/lib/providers/codeforces/fold";
import { buildAnalyzerResponse } from "@/lib/providers/codeforces/classify";
import {
  NormalizedContest,
  NormalizedProblem,
  UserProfile,
  UserRatingChange,
} from "@/lib/providers/types";

export const maxDuration = 60;

interface RawCfUser {
  handle: string;
  rating?: number;
  maxRating?: number;
  rank?: string;
  maxRank?: string;
}

let catalogCache: {
  contests: NormalizedContest[];
  problems: NormalizedProblem[];
  loadedAt: number;
} | null = null;

const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

async function fetchAllTableRows<T>(
  admin: ReturnType<typeof getAdminClient>,
  table: string
): Promise<T[]> {
  const CHUNK_SIZE = 1000;
  const { count, error: countError } = await admin
    .from(table)
    .select("*", { count: "exact", head: true });

  if (countError) {
    throw new Error(`Error counting ${table}: ${countError.message}`);
  }

  const total = count || 0;
  const promises = [];
  for (let i = 0; i < total; i += CHUNK_SIZE) {
    promises.push(admin.from(table).select("*").range(i, i + CHUNK_SIZE - 1));
  }

  const results = await Promise.all(promises);
  const rows: T[] = [];
  for (const r of results) {
    if (r.error) {
      throw new Error(`Error loading chunk from ${table}: ${r.error.message}`);
    }
    rows.push(...((r.data as T[]) || []));
  }
  return rows;
}

async function getFullCatalog(admin: ReturnType<typeof getAdminClient>): Promise<{
  allContests: NormalizedContest[];
  allProblems: NormalizedProblem[];
}> {
  const now = Date.now();
  if (catalogCache && now - catalogCache.loadedAt < CATALOG_CACHE_TTL_MS) {
    return {
      allContests: catalogCache.contests,
      allProblems: catalogCache.problems,
    };
  }

  const [contestsData, problemsData] = await Promise.all([
    fetchAllTableRows<any>(admin, "contests"),
    fetchAllTableRows<any>(admin, "problems"),
  ]);

  const allContests: NormalizedContest[] = contestsData.map((c) => ({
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

  const allProblems: NormalizedProblem[] = problemsData.map((p) => ({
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
  }));

  catalogCache = {
    contests: allContests,
    problems: allProblems,
    loadedAt: now,
  };

  return { allContests, allProblems };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle: rawHandleParam } = await params;

  // 1. Validate handle (spec , , handle validation regex)
  const parsed = parseHandle(rawHandleParam);
  if (!parsed.valid) {
    return NextResponse.json(
      { error: "bad_request", message: parsed.error },
      { status: 400 }
    );
  }

  const normalizedHandle = parsed.normalized;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1";

  // Setup internal 50s deadline using AbortController (owner decision d)
  const abortController = new AbortController();
  const deadlineTimeout = setTimeout(() => {
    abortController.abort();
  }, 50_000);

  try {
    const admin = getAdminClient();

    // 2. Check handle_cache
    const { data: cachedRow, error: cacheReadError } = await admin
      .from("handle_cache")
      .select("*")
      .eq("platform", "codeforces")
      .eq("handle", normalizedHandle)
      .maybeSingle();

    if (cacheReadError) {
      console.error("Cache read error:", cacheReadError.message);
    }

    const now = Date.now();
    const fetchedAt = cachedRow?.fetched_at ? new Date(cachedRow.fetched_at).getTime() : 0;
    const isFresh = now - fetchedAt < 10 * 60 * 1000; // < 10 minutes

    // Negative cache: not_found and fresh -> 404 with ZERO Codeforces calls
    if (cachedRow?.not_found && isFresh) {
      clearTimeout(deadlineTimeout);
      return NextResponse.json(
        { error: "not_found", message: "Codeforces user not found." },
        { status: 404 }
      );
    }

    // Rate limit check: determine whether request is cached or uncached
    const isCachedRead = Boolean(cachedRow && !cachedRow.not_found && isFresh);
    const rateLimit = await checkRateLimit(ip, isCachedRead);
    if (!rateLimit.success) {
      clearTimeout(deadlineTimeout);
      return NextResponse.json(
        { error: "rate_limited", message: "Too many requests. Please try again shortly." },
        { status: 429 }
      );
    }

    // Load full catalog of contests and problems from database (chunked pagination to avoid 1000-row limit)
    const { allContests, allProblems } = await getFullCatalog(admin);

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

    // Fresh cache read: return immediately with ZERO Codeforces calls
    if (isCachedRead) {
      clearTimeout(deadlineTimeout);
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

      return NextResponse.json(response);
    }

    // 3. Uncached / Stale -> Refresh via Codeforces API
    // Acquire global throttle before making Codeforces calls
    const acquiredThrottle = await acquireGlobalThrottle();
    if (!acquiredThrottle) {
      clearTimeout(deadlineTimeout);
      return NextResponse.json(
        { error: "busy", message: "Codeforces throttle is busy. Please try again shortly." },
        { status: 503 }
      );
    }

    // 6-hour refresh rule for user.info and user.rating
    const infoFetchedAt = cachedRow?.info_fetched_at
      ? new Date(cachedRow.info_fetched_at).getTime()
      : 0;
    const shouldRefreshInfo = !cachedRow || now - infoFetchedAt >= 6 * 60 * 60 * 1000;

    let profile: UserProfile | null = cachedRow?.profile ?? null;
    let ratingHistory: UserRatingChange[] | null = cachedRow?.rating_history ?? null;
    let displayHandle = cachedRow?.display_handle || normalizedHandle;

    if (shouldRefreshInfo) {
      try {
        const userInfoList = await cfFetch<RawCfUser[]>(
          `https://codeforces.com/api/user.info?handles=${encodeURIComponent(normalizedHandle)}`,
          { signal: abortController.signal }
        );

        if (!userInfoList || userInfoList.length === 0) {
          throw new CodeforcesUserNotFoundError("User not found");
        }

        const rawUser = userInfoList[0];
        displayHandle = rawUser.handle;
        profile = {
          handle: normalizedHandle,
          displayHandle: rawUser.handle,
          rank: rawUser.rank ?? null,
          rating: rawUser.rating ?? null,
          maxRank: rawUser.maxRank ?? null,
          maxRating: rawUser.maxRating ?? null,
        };

        const ratings = await cfFetch<UserRatingChange[]>(
          `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(normalizedHandle)}`,
          { signal: abortController.signal }
        );
        ratingHistory = ratings ?? [];
      } catch (err: unknown) {
        if (err instanceof CodeforcesUserNotFoundError) {
          // Negative cache on 404 (user not found on Codeforces)
          await admin.from("handle_cache").upsert({
            platform: "codeforces",
            handle: normalizedHandle,
            display_handle: normalizedHandle,
            not_found: true,
            fetched_at: new Date().toISOString(),
          });

          clearTimeout(deadlineTimeout);
          return NextResponse.json(
            { error: "not_found", message: "Codeforces user not found." },
            { status: 404 }
          );
        }

        // Re-throw other errors (CodeforcesUnavailableError, etc.) to outer catch
        throw err;
      }
    }

    // 4. Submission history fetch (7.6)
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

    if (isFullRebuild || baseFoldState.last_submission_id === null) {
      // First lookup or 7-day rebuild: fetch entire history
      const allSubs = await cfFetch<RawSubmission[]>(
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(normalizedHandle)}&from=1&count=50000`,
        { signal: abortController.signal }
      );
      newSubmissions = allSubs ?? [];
    } else {
      // Incremental fetch: fetch newest submissions until cursor is reached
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

    // 5. Fold submissions
    const { persisted, full } = foldSubmissions(
      baseFoldState,
      newSubmissions,
      contestsMap,
      problemsMap,
      now
    );

    // 6. Write persisted prefix to handle_cache
    const nowIso = new Date().toISOString();
    await admin.from("handle_cache").upsert({
      platform: "codeforces",
      handle: normalizedHandle,
      display_handle: displayHandle,
      not_found: false,
      profile,
      rating_history: ratingHistory,
      info_fetched_at: shouldRefreshInfo ? nowIso : cachedRow?.info_fetched_at ?? nowIso,
      attended: persisted.attended,
      stats: persisted.stats,
      last_submission_id: persisted.last_submission_id,
      fetched_at: nowIso,
      full_rebuilt_at: isFullRebuild ? nowIso : cachedRow?.full_rebuilt_at ?? nowIso,
    });

    clearTimeout(deadlineTimeout);

    // 7. Build and return compact analyzer response from full in-memory fold
    const response = buildAnalyzerResponse(
      normalizedHandle,
      displayHandle,
      0, // fresh response: ageMinutes = 0
      profile,
      ratingHistory,
      full,
      allContests,
      allProblems
    );

    return NextResponse.json(response);
  } catch (err: unknown) {
    clearTimeout(deadlineTimeout);

    const classified = classifyApiError(err);
    if (classified.status === 500) {
      logServerError(err);
    }

    return NextResponse.json(classified.body, { status: classified.status });
  }
}

