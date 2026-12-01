import "server-only";
import crypto from "crypto";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  CandidateProblem,
  SheetFilters,
  matchesFilters,
  applyLooseningLadder,
  seededShuffle,
} from "./picker";
import { getLocalDate } from "./timezone";
import { parseStoredSheetFilters } from "./schemas";
import {
  cfFetch,
  CodeforcesUnavailableError,
} from "@/lib/providers/codeforces/client";
import { fetchAnalyzerPhase1, fetchAnalyzerPhase2 } from "@/lib/analyzer/service";
import type { ProblemStats } from "@/lib/providers/codeforces/fold";
import { fetchAllPages } from "@/lib/supabase/paging";
import {
  buildSolvedMapFromStats,
  buildUserProblemStatsRows,
  diffUserProblemStatsRows,
  selectItemsSolvedOnSetDate,
  ExistingUserProblemStatsRow,
} from "./solves";
import {
  SheetsRefreshRateLimitedError,
  LinkedHandleNotFoundError,
  SheetActionError,
} from "./errors";

export { SheetsRefreshRateLimitedError, LinkedHandleNotFoundError, SheetActionError };

export interface UserSolvedInfo {
  linked: boolean;
  handle?: string;
  solvedMap: Map<string, number>; // canonical_id -> first_ac_at seconds
}

/**
 * Refreshes user's solved problems from Codeforces if handle is linked.
 * Respects global throttle and 10-minute cache. Throws CodeforcesUnavailableError on CF outage.
 */
export async function refreshUserSolves(
  admin: ReturnType<typeof getAdminClient>,
  userId: string
): Promise<UserSolvedInfo> {
  const { data: link } = await admin
    .from("linked_handles")
    .select("handle")
    .eq("user_id", userId)
    .eq("platform", "codeforces")
    .maybeSingle();

  if (!link || !link.handle) {
    return { linked: false, solvedMap: new Map() };
  }

  const handle = link.handle;
  // Per-user rate-limit bucket instead of one shared "127.0.0.1" bucket for everyone.
  const result = await fetchAnalyzerPhase1(handle, `user:${userId}`);

  if (!result.success) {
    if (result.status === 503 || result.status === 504) {
      throw new CodeforcesUnavailableError("Codeforces is unavailable");
    }
    if (result.status === 429) {
      // Never treat a throttled refresh as "nothing solved".
      throw new SheetsRefreshRateLimitedError();
    }
    if (result.status === 404) {
      // The linked account was renamed or deleted on Codeforces: ask the user to re-link.
      throw new LinkedHandleNotFoundError();
    }
    throw new Error(`Solve refresh failed (${result.status}: ${result.error})`);
  }

  // Persist the incremental fold so the next sheet action within 10 minutes is a
  // cached read instead of another full user.status fetch. Phase 2 (user.rating) writes
  // handle_cache only when both calls succeed (Option A); a failure here is only logged.
  if (!result.isFresh) {
    const persisted = await fetchAnalyzerPhase2(handle, result.phase1Context);
    if (!persisted.success) {
      console.error("handle_cache persist after solve refresh skipped:", persisted.error);
    }
  }

  // First-AC epoch time for EVERY solved problem (contest, virtual, out-of-competition
  // and practice), taken from the fold stats, never from relative contest seconds.
  const solvedMap = buildSolvedMapFromStats(result.stats);

  // Persist user_problem_stats and merge any historical rows
  // that the current fold does not cover.
  const existingRows = await syncUserProblemStats(admin, userId, result.stats);
  for (const row of existingRows) {
    if (row.first_ac_at && !solvedMap.has(row.problem_id)) {
      solvedMap.set(row.problem_id, Math.floor(Date.parse(row.first_ac_at) / 1000));
    }
  }

  return { linked: true, handle, solvedMap };
}

const UPS_COLUMNS =
  "problem_id, first_attempt_at, first_ac_at, attempts, fail_counts, first_ac_mode, first_ac_seconds";
const UPS_UPSERT_CHUNK = 500;

/**
 * Writes new or changed user_problem_stats rows for a linked user. After
 * linking, the server fetches the full history once and writes user_problem_stats; later
 * refreshes are incremental. Returns the rows that were stored before this call.
 * Failures are logged and do not block the caller's solve check.
 */
export async function syncUserProblemStats(
  admin: ReturnType<typeof getAdminClient>,
  userId: string,
  stats: Record<string, ProblemStats>
): Promise<ExistingUserProblemStatsRow[]> {
  let existing: ExistingUserProblemStatsRow[] = [];
  try {
    existing = await fetchAllPages<ExistingUserProblemStatsRow>((from, to) =>
      admin
        .from("user_problem_stats")
        .select(UPS_COLUMNS)
        .eq("user_id", userId)
        .eq("platform", "codeforces")
        .order("problem_id", { ascending: true })
        .range(from, to)
    );
  } catch (err) {
    console.error(
      "user_problem_stats read failed:",
      err instanceof Error ? err.message : String(err)
    );
    return [];
  }

  const changed = diffUserProblemStatsRows(
    buildUserProblemStatsRows(userId, "codeforces", stats),
    existing
  );

  const nowIso = new Date().toISOString();
  for (let i = 0; i < changed.length; i += UPS_UPSERT_CHUNK) {
    const chunk = changed.slice(i, i + UPS_UPSERT_CHUNK).map((r) => ({ ...r, updated_at: nowIso }));
    const { error } = await admin
      .from("user_problem_stats")
      .upsert(chunk, { onConflict: "user_id,platform,problem_id" });
    if (error) {
      console.error("user_problem_stats upsert failed:", error.message);
      break;
    }
  }

  return existing;
}

/**
 * Builds candidate problem pool for a sheet, excluding solved problems,
 * problems already given in this sheet, and swapped problems.
 */
export async function getCandidatePool(
  admin: ReturnType<typeof getAdminClient>,
  userId: string,
  sheetId?: number | string,
  filters?: SheetFilters,
  solvedCanonicalIds: Set<string> = new Set()
): Promise<{
  allAvailable: CandidateProblem[];
  matching: CandidateProblem[];
}> {
  const excludedCanonicals = new Set<string>(solvedCanonicalIds);

  // If existing sheet, exclude problems already in daily_set_items and sheet_swapped.
  // Every query below is paged; PostgREST would otherwise cap each at 1000 rows.
  if (sheetId) {
    const [existingItems, swappedItems] = await Promise.all([
      fetchAllPages<{ canonical_id: string }>((from, to) =>
        admin
          .from("daily_set_items")
          .select("canonical_id")
          .eq("sheet_id", sheetId)
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<{ canonical_id: string }>((from, to) =>
        admin
          .from("sheet_swapped")
          .select("canonical_id")
          .eq("sheet_id", sheetId)
          .order("canonical_id", { ascending: true })
          .range(from, to)
      ),
    ]);

    for (const item of existingItems) {
      excludedCanonicals.add(item.canonical_id);
    }
    for (const item of swappedItems) {
      excludedCanonicals.add(item.canonical_id);
    }
  }

  // Full catalogue of problems from contests with a start time. Errors propagate so a
  // failed read never produces (and freezes) an empty daily set.
  const problems = await fetchAllPages<CandidateProblem>((from, to) =>
    admin
      .from("problems")
      .select("id, canonical_id, rating, tags, solved_count, contest_start")
      .not("contest_start", "is", null)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const allAvailable: CandidateProblem[] = [];
  const matching: CandidateProblem[] = [];

  for (const p of problems) {
    if (excludedCanonicals.has(p.canonical_id)) {
      continue;
    }

    const candidate: CandidateProblem = {
      id: p.id,
      canonical_id: p.canonical_id,
      rating: p.rating,
      tags: p.tags,
      solved_count: p.solved_count,
      contest_start: p.contest_start,
    };

    allAvailable.push(candidate);

    if (filters && matchesFilters(candidate, filters)) {
      matching.push(candidate);
    }
  }

  return { allAvailable, matching };
}

/**
 * Generates today's daily set for a sheet lazily upon first visit.
 * Idempotent: returns existing set if already generated for set_date >= today.
 */
export async function generateDailySetForSheet(
  admin: ReturnType<typeof getAdminClient>,
  sheetId: number,
  userId: string
) {
  // 1. Verify sheet ownership
  const { data: sheet, error: sheetErr } = await admin
    .from("sheets")
    .select("*")
    .eq("id", sheetId)
    .eq("user_id", userId)
    .single();

  if (sheetErr || !sheet) {
    throw new SheetActionError(404, "Sheet not found or unauthorized");
  }

  // 2. Determine local date in user's timezone
  const { data: profile } = await admin
    .from("profiles")
    .select("timezone")
    .eq("id", userId)
    .maybeSingle();

  const tz = profile?.timezone || "UTC";
  const today = getLocalDate(new Date(), tz);

  // Check if set already exists for this sheet with set_date >= today
  const { data: existingSet } = await admin
    .from("daily_sets")
    .select("*, daily_set_items(*)")
    .eq("sheet_id", sheetId)
    .gte("set_date", today)
    .order("set_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingSet) {
    // Return existing frozen set
    return {
      set: existingSet,
      items: existingSet.daily_set_items || [],
      created: false,
    };
  }

  // 3. Refresh user solved data from Codeforces (1 incremental call)
  const userSolved = await refreshUserSolves(admin, userId);
  const solvedCanonicalSet = new Set(userSolved.solvedMap.keys());

  // 4. Build candidate pool
  // Never trust the stored JSON shape (direct PostgREST writes skip zod).
  const filters: SheetFilters = parseStoredSheetFilters(sheet.filters);
  const { allAvailable, matching } = await getCandidatePool(
    admin,
    userId,
    sheetId,
    filters,
    solvedCanonicalSet
  );

  let pool = matching;
  let loosenedSteps: string[] = [];
  let shortBy = 0;

  // 5. If pool < problems_per_day -> apply loosening ladder
  if (pool.length < sheet.problems_per_day) {
    const ladderResult = applyLooseningLadder(
      allAvailable,
      filters,
      sheet.problems_per_day,
      new Set<string>()
    );
    pool = ladderResult.pool;
    loosenedSteps = ladderResult.stepsTaken;
    shortBy = ladderResult.shortBy;
  }

  // 6. Deterministic seeded shuffle (seed = sha256(sheet_id + ":" + date))
  const seed = crypto
    .createHash("sha256")
    .update(`${sheetId}:${today}`)
    .digest("hex");

  const shuffled = seededShuffle(pool, seed);
  const picked = shuffled.slice(0, sheet.problems_per_day);
  const problemIds = picked.map((p) => p.id);

  // 7. Atomic creation via create_daily_set RPC (ON CONFLICT DO NOTHING)
  const { data: setId, error: rpcErr } = await admin.rpc("create_daily_set", {
    p_sheet: sheetId,
    p_user: userId,
    p_date: today,
    p_tz: tz,
    p_seed: seed,
    p_loosened: loosenedSteps,
    p_short_by: shortBy,
    p_problem_ids: problemIds,
  });

  if (rpcErr) {
    console.error("create_daily_set RPC error:", rpcErr);
    throw rpcErr;
  }

  const finalSetId = setId;

  // Read the created set and items (or existing if another tab won). An error here
  // must not be reported as an empty "today" set.
  const { data: createdSet, error: readErr } = await admin
    .from("daily_sets")
    .select("*, daily_set_items(*)")
    .eq("sheet_id", sheetId)
    .eq("set_date", today)
    .single();
  if (readErr || !createdSet) {
    throw new Error(`Daily set read after create failed: ${readErr?.message ?? "no row"}`);
  }

  return {
    set: createdSet,
    items: createdSet.daily_set_items || [],
    created: Boolean(finalSetId),
  };
}

/**
 * Swaps an unsolved item from today's set with a replacement from the candidate pool.
 * Enforces max 2 swaps per day and atomic record in sheet_swapped.
 */
export async function swapItem(
  admin: ReturnType<typeof getAdminClient>,
  sheetId: number,
  userId: string,
  itemId: number
) {
  // Verify sheet ownership
  const { data: sheet } = await admin
    .from("sheets")
    .select("*")
    .eq("id", sheetId)
    .eq("user_id", userId)
    .single();

  if (!sheet) {
    throw new SheetActionError(404, "Sheet not found or unauthorized");
  }

  // Find today's set
  const { data: todaySet } = await admin
    .from("daily_sets")
    .select("*")
    .eq("sheet_id", sheetId)
    .order("set_date", { ascending: false })
    .limit(1)
    .single();

  if (!todaySet) {
    throw new SheetActionError(404, "No active daily set found to swap.");
  }

  // Swapping is strictly restricted to today's active set.
  // "today" in the SET's stored timezone, exactly as the swap_item SQL guard (0011)
  // computes it; the profile timezone may have changed since the set was generated.
  const today = getLocalDate(new Date(), todaySet.tz || "UTC");

  if (todaySet.set_date !== today) {
    throw new SheetActionError(400, "Swapping is only allowed on today's active daily set.");
  }

  if (todaySet.swaps_used >= 2) {
    throw new SheetActionError(400, "Maximum limit of 2 swaps per day reached.");
  }

  // Verify item belongs to today's set and is unsolved
  const { data: item } = await admin
    .from("daily_set_items")
    .select("*")
    .eq("id", itemId)
    .eq("set_id", todaySet.id)
    .eq("user_id", userId)
    .is("solved_at", null)
    .maybeSingle();

  if (!item) {
    throw new SheetActionError(
      400,
      "Item not found or already solved. Only unsolved items can be swapped."
    );
  }

  // Refresh user solved status
  const userSolved = await refreshUserSolves(admin, userId);
  const solvedCanonicalSet = new Set(userSolved.solvedMap.keys());

  // Find replacement candidates (re-validated filters)
  const filters: SheetFilters = parseStoredSheetFilters(sheet.filters);
  const { allAvailable, matching } = await getCandidatePool(
    admin,
    userId,
    sheetId,
    filters,
    solvedCanonicalSet
  );

  let replacementPool = matching;
  if (replacementPool.length === 0) {
    const ladder = applyLooseningLadder(allAvailable, filters, 1, new Set<string>());
    replacementPool = ladder.pool;
  }

  if (replacementPool.length === 0) {
    throw new SheetActionError(400, "No eligible replacement problems available in catalog.");
  }

  // Deterministic seed for swap
  const swapSeed = crypto
    .createHash("sha256")
    .update(`${sheetId}:${todaySet.set_date}:swap:${todaySet.swaps_used + 1}`)
    .digest("hex");

  const pickedReplacement = seededShuffle(replacementPool, swapSeed)[0];

  // Call swap_item RPC
  const { error: swapErr } = await admin.rpc("swap_item", {
    p_item: itemId,
    p_user: userId,
    p_new_problem: pickedReplacement.id,
  });

  if (swapErr) {
    console.error("swap_item RPC error:", swapErr);
    throw swapErr;
  }

  return {
    success: true,
    swappedItemId: itemId,
    newProblemId: pickedReplacement.id,
    newCanonicalId: pickedReplacement.canonical_id,
  };
}

const VERIFY_COOLDOWN_MS = 60_000;

/**
 * On-demand solve verification with 60-second cooldown.
 */
export async function verifyDailySetSolves(
  admin: ReturnType<typeof getAdminClient>,
  sheetId: number,
  userId: string
) {
  // Find latest set for sheet
  const { data: set } = await admin
    .from("daily_sets")
    .select("*, daily_set_items(*)")
    .eq("sheet_id", sheetId)
    .eq("user_id", userId)
    .order("set_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!set) {
    throw new SheetActionError(404, "No active daily set found.");
  }

  // Claim the 60-second cooldown atomically BEFORE calling Codeforces. A single
  // conditional UPDATE succeeds for exactly one of N concurrent requests.
  const now = Date.now();
  const claimedAtIso = new Date(now).toISOString();
  const cutoffIso = new Date(now - VERIFY_COOLDOWN_MS).toISOString();
  const { data: claimed, error: claimErr } = await admin
    .from("daily_sets")
    .update({ last_checked_at: claimedAtIso })
    .eq("id", set.id)
    .or(`last_checked_at.is.null,last_checked_at.lt."${cutoffIso}"`)
    .select("id");

  if (claimErr) {
    throw new Error(`Verify cooldown claim failed: ${claimErr.message}`);
  }

  if (!claimed || claimed.length === 0) {
    const { data: current } = await admin
      .from("daily_sets")
      .select("last_checked_at")
      .eq("id", set.id)
      .maybeSingle();
    const lastChecked = current?.last_checked_at ?? set.last_checked_at;
    const elapsedMs = lastChecked ? now - new Date(lastChecked).getTime() : 0;
    return {
      cooldown: true,
      cooldownRemainingSeconds: Math.max(1, Math.ceil((VERIFY_COOLDOWN_MS - elapsedMs) / 1000)),
      last_checked_at: lastChecked,
      updatedCount: 0,
    };
  }

  // Refresh user stats from Codeforces (1 call). If it fails, release the claim so the
  // user is not locked out for 60 seconds by an outage or throttle.
  let userSolved: UserSolvedInfo;
  try {
    userSolved = await refreshUserSolves(admin, userId);
  } catch (refreshErr) {
    const { error: releaseErr } = await admin
      .from("daily_sets")
      .update({ last_checked_at: set.last_checked_at ?? null })
      .eq("id", set.id)
      .eq("last_checked_at", claimedAtIso);
    if (releaseErr) {
      // Worst case the user waits out the 60 s cooldown; the original error still surfaces.
      console.error("Verify cooldown release failed:", releaseErr.message);
    }
    throw refreshErr;
  }

  let updatedCount = 0;
  const items = set.daily_set_items || [];

  // AC must fall on set_date in the set's timezone
  const newlySolved = selectItemsSolvedOnSetDate(items, userSolved.solvedMap, set.set_date, set.tz);
  for (const { id, solvedAtIso } of newlySolved) {
    const { error: updErr } = await admin
      .from("daily_set_items")
      .update({ solved_at: solvedAtIso })
      .eq("id", id)
      .is("solved_at", null);
    if (updErr) {
      console.error("daily_set_items solved_at update failed:", updErr.message);
      continue;
    }
    const item = items.find((it: { id: number }) => it.id === id);
    if (item) item.solved_at = solvedAtIso;
    updatedCount++;
  }

  return {
    cooldown: false,
    last_checked_at: claimedAtIso,
    updatedCount,
    items,
  };
}
