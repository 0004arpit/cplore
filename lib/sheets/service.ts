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
import { getLocalDate, isSubmissionOnSetDate } from "./timezone";
import {
  cfFetch,
  CodeforcesUnavailableError,
} from "@/lib/providers/codeforces/client";
import { fetchAnalyzerPhase1 } from "@/lib/analyzer/service";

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
  const result = await fetchAnalyzerPhase1(handle, "127.0.0.1");

  if (!result.success) {
    if (result.status === 503 || result.status === 504) {
      throw new CodeforcesUnavailableError("Codeforces is unavailable");
    }
    return { linked: false, solvedMap: new Map() };
  }

  const solvedMap = new Map<string, number>();

  if (result.success && result.data?.contests) {
    for (const contest of result.data.contests) {
      if (contest.problems) {
        for (const prob of contest.problems) {
          if (prob.solvedAtSec !== null) {
            solvedMap.set(prob.canonical, prob.solvedAtSec);
          }
        }
      }
    }
  }

  // Also query existing user_problem_stats to ensure any historical ACs are included
  const { data: dbStats } = await admin
    .from("user_problem_stats")
    .select("problem_id, first_ac_at")
    .eq("user_id", userId)
    .eq("platform", "codeforces")
    .not("first_ac_at", "is", null);

  if (dbStats) {
    for (const row of dbStats) {
      if (row.first_ac_at && !solvedMap.has(row.problem_id)) {
        const sec = Math.floor(new Date(row.first_ac_at).getTime() / 1000);
        solvedMap.set(row.problem_id, sec);
      }
    }
  }

  return { linked: true, handle, solvedMap };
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

  // If existing sheet, exclude problems already in daily_set_items and sheet_swapped
  if (sheetId) {
    const [existingItems, swappedItems] = await Promise.all([
      admin
        .from("daily_set_items")
        .select("canonical_id")
        .eq("sheet_id", sheetId),
      admin
        .from("sheet_swapped")
        .select("canonical_id")
        .eq("sheet_id", sheetId),
    ]);

    if (existingItems.data) {
      for (const item of existingItems.data) {
        excludedCanonicals.add(item.canonical_id);
      }
    }

    if (swappedItems.data) {
      for (const item of swappedItems.data) {
        excludedCanonicals.add(item.canonical_id);
      }
    }
  }

  // Fetch problems from finished contests with contest_start not null
  const { data: problems, error } = await admin
    .from("problems")
    .select("id, canonical_id, rating, tags, solved_count, contest_start")
    .not("contest_start", "is", null)
    .limit(10000);

  if (error || !problems) {
    console.error("Fetch problems error:", error);
    return { allAvailable: [], matching: [] };
  }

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
    throw new Error("Sheet not found or unauthorized");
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
  const filters: SheetFilters = sheet.filters || {};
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

  // Read the created set and items (or existing if another tab won)
  const { data: createdSet } = await admin
    .from("daily_sets")
    .select("*, daily_set_items(*)")
    .eq("sheet_id", sheetId)
    .eq("set_date", today)
    .single();

  return {
    set: createdSet,
    items: createdSet?.daily_set_items || [],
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
    throw new Error("Sheet not found or unauthorized");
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
    throw new Error("No active daily set found to swap.");
  }

  if (todaySet.swaps_used >= 2) {
    throw new Error("Maximum of 2 swaps per daily set reached.");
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
    throw new Error("Item not found or already solved. Only unsolved items can be swapped.");
  }

  // Refresh user solved status
  const userSolved = await refreshUserSolves(admin, userId);
  const solvedCanonicalSet = new Set(userSolved.solvedMap.keys());

  // Find replacement candidates
  const { allAvailable, matching } = await getCandidatePool(
    admin,
    userId,
    sheetId,
    sheet.filters,
    solvedCanonicalSet
  );

  let replacementPool = matching;
  if (replacementPool.length === 0) {
    const ladder = applyLooseningLadder(allAvailable, sheet.filters, 1, new Set<string>());
    replacementPool = ladder.pool;
  }

  if (replacementPool.length === 0) {
    throw new Error("No eligible replacement problems available in catalog.");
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
    throw new Error("No active daily set found.");
  }

  // Enforce 60-second cooldown
  const now = Date.now();
  if (set.last_checked_at) {
    const elapsedMs = now - new Date(set.last_checked_at).getTime();
    if (elapsedMs < 60_000) {
      return {
        cooldown: true,
        cooldownRemainingSeconds: Math.ceil((60_000 - elapsedMs) / 1000),
        last_checked_at: set.last_checked_at,
        updatedCount: 0,
      };
    }
  }

  // Refresh user stats from Codeforces (1 call)
  const userSolved = await refreshUserSolves(admin, userId);

  let updatedCount = 0;
  const items = set.daily_set_items || [];

  for (const item of items) {
    if (item.solved_at !== null) continue;

    const acSec = userSolved.solvedMap.get(item.canonical_id);
    if (acSec !== undefined) {
      const acMs = acSec * 1000;
      // Check if solve occurred on set_date in the set's timezone
      if (isSubmissionOnSetDate(acMs, set.set_date, set.tz)) {
        const solvedIso = new Date(acMs).toISOString();
        await admin
          .from("daily_set_items")
          .update({ solved_at: solvedIso })
          .eq("id", item.id);
        item.solved_at = solvedIso;
        updatedCount++;
      }
    }
  }

  // Update last_checked_at timestamp on the daily set
  const checkedAtIso = new Date().toISOString();
  await admin
    .from("daily_sets")
    .update({ last_checked_at: checkedAtIso })
    .eq("id", set.id);

  return {
    cooldown: false,
    last_checked_at: checkedAtIso,
    updatedCount,
    items,
  };
}
