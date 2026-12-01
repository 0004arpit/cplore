import "server-only";
import { getAdminClient } from "@/lib/supabase/admin";
import { SheetDailySetState } from "@/lib/sheets/streak";
import {
  computeEarnedBadges,
  diffNewBadges,
  EarnedBadge,
  BADGE_DEFINITIONS,
  BadgeKind,
} from "@/lib/social/badges";
import {
  rankLeaderboardEntries,
  filterOptInFriends,
  computeUserStreaks,
  LeaderboardEntry,
} from "@/lib/social/leaderboard";
import {
  buildWeeklyReport,
  mergeSolvedItems,
  WeeklyReportSummary,
  SolvedProblemItem,
} from "@/lib/social/weekly-report";
import { friendIdParamSchema } from "@/lib/social/schemas";
import { buildFriendSummary, FriendSummary } from "@/lib/social/friends";
import { fetchAllPages } from "@/lib/supabase/paging";

export type { FriendSummary };

export interface FriendsListResponse {
  accepted: FriendSummary[];
  incoming: FriendSummary[];
  outgoing: FriendSummary[];
}

/**
 * Synchronizes streak milestone badges into public.badges for the specified user.
 */
export async function syncUserBadges(
  userId: string,
  longestStreak: number
): Promise<EarnedBadge[]> {
  const admin = getAdminClient();
  const computed = computeEarnedBadges(longestStreak);

  const { data: existingBadges, error: fetchErr } = await admin
    .from("badges")
    .select("kind, earned_at")
    .eq("user_id", userId);

  if (fetchErr) {
    console.error("Error fetching existing badges for sync:", fetchErr);
  }

  const existingList = existingBadges || [];
  const existingMap = new Map(existingList.map((b) => [b.kind, b.earned_at]));
  const newKinds = diffNewBadges(computed, existingList);

  if (newKinds.length > 0) {
    const rowsToInsert = newKinds.map((kind) => ({
      user_id: userId,
      kind,
      earned_at: new Date().toISOString(),
    }));

    const { error: insertErr } = await admin
      .from("badges")
      .upsert(rowsToInsert, { onConflict: "user_id,kind" });

    if (insertErr) {
      console.error("Error upserting new badges:", insertErr);
    }
  }

  // Return all earned badges with actual earned_at timestamps if present
  return computed.map((b) => ({
    ...b,
    earnedAt: existingMap.get(b.kind) || new Date().toISOString(),
  }));
}

/**
 * Lists user friendships (accepted, incoming, outgoing). Handle and display name are shown
 * only for users who are public.
 */
export async function listFriendships(userId: string): Promise<FriendsListResponse> {
  const admin = getAdminClient();

  const { data: rows, error } = await admin
    .from("friendships")
    .select("user_id, friend_id, status, created_at")
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`);

  if (error || !rows) {
    console.error("Error fetching friendships:", error);
    return { accepted: [], incoming: [], outgoing: [] };
  }

  const otherUserIds = Array.from(
    new Set(rows.map((r) => (r.user_id === userId ? r.friend_id : r.user_id)))
  );

  let profilesMap = new Map<string, { displayName: string | null; isPublic: boolean }>();
  let handlesMap = new Map<string, string>();

  if (otherUserIds.length > 0) {
    const [{ data: profiles }, { data: handles }] = await Promise.all([
      admin
        .from("profiles")
        .select("id, display_name, is_public")
        .in("id", otherUserIds),
      admin
        .from("linked_handles")
        .select("user_id, handle, display_handle")
        .eq("platform", "codeforces")
        .in("user_id", otherUserIds),
    ]);

    if (profiles) {
      for (const p of profiles) {
        profilesMap.set(p.id, { displayName: p.display_name, isPublic: p.is_public });
      }
    }
    if (handles) {
      for (const h of handles) {
        handlesMap.set(h.user_id, h.display_handle || h.handle);
      }
    }
  }

  const accepted: FriendSummary[] = [];
  const incoming: FriendSummary[] = [];
  const outgoing: FriendSummary[] = [];

  for (const row of rows) {
    // Identity of a non-public friend is masked; the friendship row itself stays.
    const summary = buildFriendSummary(row, userId, profilesMap, handlesMap);

    if (row.status === "accepted") {
      accepted.push(summary);
    } else if (summary.direction === "outgoing") {
      outgoing.push(summary);
    } else {
      incoming.push(summary);
    }
  }

  return { accepted, incoming, outgoing };
}

/**
 * Sends a friend request to a user by Codeforces handle.
 * Protects privacy by returning 404 if user does not exist or has is_public = false.
 */
export async function sendFriendRequest(
  userId: string,
  targetHandle: string
): Promise<{ success?: boolean; error?: string; status: number }> {
  const admin = getAdminClient();
  const normalized = targetHandle.trim().toLowerCase();

  // 1. Look up target user in linked_handles. Exact match: stored handles are
  //    lowercase (CHECK handle = lower(handle)); ILIKE treated "_" as a wildcard.
  const { data: targetHandleRow, error: handleErr } = await admin
    .from("linked_handles")
    .select("user_id, handle")
    .eq("platform", "codeforces")
    .eq("handle", normalized)
    .maybeSingle();

  if (handleErr || !targetHandleRow) {
    return {
      error: "User not found or has not opted in to social features.",
      status: 404,
    };
  }

  const targetUserId = targetHandleRow.user_id;

  // 2. Reject self-request
  if (targetUserId === userId) {
    return { error: "You cannot add yourself as a friend.", status: 400 };
  }

  // 3. Check target user profile is_public
  const { data: targetProfile, error: profileErr } = await admin
    .from("profiles")
    .select("is_public")
    .eq("id", targetUserId)
    .maybeSingle();

  if (profileErr || !targetProfile || !targetProfile.is_public) {
    // Return identical 404 to avoid enumeration of private users
    return {
      error: "User not found or has not opted in to social features.",
      status: 404,
    };
  }

  // 4. Check existing friendship
  const { data: existing, error: existErr } = await admin
    .from("friendships")
    .select("user_id, friend_id, status")
    .or(
      `and(user_id.eq.${userId},friend_id.eq.${targetUserId}),and(user_id.eq.${targetUserId},friend_id.eq.${userId})`
    )
    // Legacy pairs may have rows in both directions; read one instead of erroring.
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existErr) {
    console.error("Error checking existing friendship:", existErr);
    return { error: "Failed to verify friendship status.", status: 500 };
  }

  if (existing) {
    if (existing.status === "accepted") {
      return { error: "You are already friends with this user.", status: 400 };
    }
    if (existing.user_id === userId) {
      return { error: "Friend request is already pending.", status: 400 };
    }
    return {
      error: "This user already sent you a friend request. Please check your incoming requests.",
      status: 400,
    };
  }

  // 5. Insert pending friendship
  const { error: insertErr } = await admin.from("friendships").insert({
    user_id: userId,
    friend_id: targetUserId,
    status: "pending",
  });

  if (insertErr) {
    // A concurrent request between the same two users lost the race against the
    // unique pair index (migration 0013) or the primary key.
    if (insertErr.code === "23505") {
      return {
        error: "A friend request between you two already exists. Refresh to see it.",
        status: 409,
      };
    }
    console.error("Error inserting friendship:", insertErr.message);
    return { error: "Failed to send friend request.", status: 500 };
  }

  return { success: true, status: 200 };
}

/**
 * Responds to an incoming pending friend request (accept or decline).
 */
export async function respondFriendRequest(
  userId: string,
  senderUserId: string,
  action: "accept" | "decline"
): Promise<{ success?: boolean; error?: string; status: number }> {
  if (!friendIdParamSchema.safeParse(senderUserId).success) {
    return { error: "Invalid friend id.", status: 400 };
  }

  const admin = getAdminClient();

  const { data: existing, error: fetchErr } = await admin
    .from("friendships")
    .select("*")
    .eq("user_id", senderUserId)
    .eq("friend_id", userId)
    .eq("status", "pending")
    .maybeSingle();

  if (fetchErr || !existing) {
    return { error: "Friend request not found.", status: 404 };
  }

  if (action === "accept") {
    const { error: updateErr } = await admin
      .from("friendships")
      .update({ status: "accepted" })
      .eq("user_id", senderUserId)
      .eq("friend_id", userId);

    if (updateErr) {
      console.error("Error accepting friend request:", updateErr);
      return { error: "Failed to accept friend request.", status: 500 };
    }
  } else {
    const { error: deleteErr } = await admin
      .from("friendships")
      .delete()
      .eq("user_id", senderUserId)
      .eq("friend_id", userId);

    if (deleteErr) {
      console.error("Error declining friend request:", deleteErr);
      return { error: "Failed to decline friend request.", status: 500 };
    }
  }

  return { success: true, status: 200 };
}

/**
 * Removes an accepted friendship or cancels an outgoing request.
 */
export async function removeFriendship(
  userId: string,
  targetUserId: string
): Promise<{ success?: boolean; error?: string; status: number }> {
  // Defense in depth: never pass an unvalidated id to the service-role client.
  if (!friendIdParamSchema.safeParse(targetUserId).success) {
    return { error: "Invalid friend id.", status: 400 };
  }

  const admin = getAdminClient();

  // Two parameterized deletes instead of an interpolated .or() filter string.
  const [outgoing, incoming] = await Promise.all([
    admin
      .from("friendships")
      .delete()
      .eq("user_id", userId)
      .eq("friend_id", targetUserId),
    admin
      .from("friendships")
      .delete()
      .eq("user_id", targetUserId)
      .eq("friend_id", userId),
  ]);

  const error = outgoing.error || incoming.error;
  if (error) {
    console.error("Error deleting friendship:", error);
    return { error: "Failed to remove friendship.", status: 500 };
  }

  return { success: true, status: 200 };
}

/**
 * Retrieves server-verified friends leaderboard (weekly or all-time).
 */
export async function getFriendsLeaderboard(
  userId: string,
  metric: "weekly" | "all_time" = "weekly"
): Promise<LeaderboardEntry[]> {
  const admin = getAdminClient();

  // Call security definer aggregate function
  const { data: rawRows, error } = await admin.rpc("get_friends_leaderboard", {
    p_user: userId,
  });

  if (error || !rawRows) {
    console.error("Error calling get_friends_leaderboard RPC:", error);
    return [];
  }

  const userIds: string[] = rawRows.map((r: { user_id: string }) => r.user_id);

  // Fetch daily sets for eligible users to derive current and longest streak
  const streaksMap = new Map<string, { current: number; longest: number }>();

  if (userIds.length > 0) {
    // Paged past PostgREST's 1000-row cap: a few friends with long streaks exceed it fast.
    const [dailySets, items, tzRows] = await Promise.all([
      fetchAllPages<{ id: number; user_id: string; set_date: string }>((from, to) =>
        admin
          .from("daily_sets")
          .select("id, user_id, set_date")
          .in("user_id", userIds)
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<{ set_id: number; solved_at: string | null }>((from, to) =>
        admin
          .from("daily_set_items")
          .select("set_id, solved_at")
          .in("user_id", userIds)
          .order("id", { ascending: true })
          .range(from, to)
      ),
      // Each user's own timezone decides their "today".
      fetchAllPages<{ id: string; timezone: string | null }>((from, to) =>
        admin
          .from("profiles")
          .select("id, timezone")
          .in("id", userIds)
          .order("id", { ascending: true })
          .range(from, to)
      ),
    ]);

    // Group items by set_id
    const itemsBySet = new Map<number, Array<{ solved_at: string | null }>>();
    if (items) {
      for (const item of items) {
        const list = itemsBySet.get(item.set_id) || [];
        list.push({ solved_at: item.solved_at });
        itemsBySet.set(item.set_id, list);
      }
    }

    // Group sets by user_id
    const setsByUser = new Map<string, SheetDailySetState[]>();
    if (dailySets) {
      for (const ds of dailySets) {
        const setList = setsByUser.get(ds.user_id) || [];
        const setItems = (itemsBySet.get(ds.id) || []).map((it, idx) => ({
          position: idx,
          problem_id: "",
          canonical_id: "",
          solved_at: it.solved_at,
        }));

        setList.push({
          set_date: ds.set_date,
          items: setItems,
        });
        setsByUser.set(ds.user_id, setList);
      }
    }

    const timezoneByUser = new Map<string, string>();
    for (const row of tzRows) {
      if (row.timezone) timezoneByUser.set(row.id, row.timezone);
    }
    const computed = computeUserStreaks(userIds, setsByUser, timezoneByUser, new Date());
    for (const [uid, st] of computed) streaksMap.set(uid, st);
  }

  const candidateEntries: LeaderboardEntry[] = rawRows.map(
    (row: {
      user_id: string;
      handle: string | null;
      display_name: string | null;
      is_public: boolean;
      weekly_solves: number | string;
      all_time_solves: number | string;
    }) => {
      const st = streaksMap.get(row.user_id) || { current: 0, longest: 0 };
      return {
        userId: row.user_id,
        handle: row.handle,
        displayName: row.display_name,
        isPublic: Boolean(row.is_public),
        weeklySolves: Number(row.weekly_solves) || 0,
        allTimeSolves: Number(row.all_time_solves) || 0,
        currentStreak: st.current,
        longestStreak: st.longest,
      };
    }
  );

  const privacyFiltered = filterOptInFriends(candidateEntries, userId);
  return rankLeaderboardEntries(privacyFiltered, metric);
}

const WEEKLY_SOLVES_LOOKBACK_MS = 8 * 24 * 60 * 60 * 1000;
const PROBLEM_META_CHUNK = 200;

/**
 * Builds weekly report and synchronizes earned badges for the authenticated user.
 */
export async function getWeeklyReportAndBadges(userId: string): Promise<{
  report: WeeklyReportSummary;
  badges: EarnedBadge[];
  profile: { displayName: string | null; timezone: string; isPublic: boolean };
  linkedHandle: string | null;
}> {
  const admin = getAdminClient();

  // The report only looks at the last 7 local days; 8 days back from now covers every
  // timezone, so older first-AC rows (possibly thousands) are not read at all.
  const solvesSinceIso = new Date(Date.now() - WEEKLY_SOLVES_LOOKBACK_MS).toISOString();

  const [
    { data: profile },
    { data: handleRow },
    dailySets,
    dailyItems,
    statsSolves,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("display_name, timezone, is_public")
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("linked_handles")
      .select("handle, display_handle")
      .eq("user_id", userId)
      .eq("platform", "codeforces")
      .maybeSingle(),
    // All sets and items are needed for the streak; paged past the 1000-row cap.
    fetchAllPages<{ id: number; set_date: string }>((from, to) =>
      admin
        .from("daily_sets")
        .select("id, set_date")
        .eq("user_id", userId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{
      set_id: number;
      problem_id: string;
      canonical_id: string | null;
      solved_at: string | null;
    }>((from, to) =>
      admin
        .from("daily_set_items")
        .select("set_id, problem_id, canonical_id, solved_at")
        .eq("user_id", userId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{ problem_id: string; first_ac_at: string | null }>((from, to) =>
      admin
        .from("user_problem_stats")
        .select("problem_id, first_ac_at")
        .eq("user_id", userId)
        .gte("first_ac_at", solvesSinceIso)
        .order("problem_id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const timezone = profile?.timezone || "UTC";

  // Group items by set_id for streak calculation
  const itemsBySet = new Map<number, Array<{ solved_at: string | null }>>();
  if (dailyItems) {
    for (const item of dailyItems) {
      const list = itemsBySet.get(item.set_id) || [];
      list.push({ solved_at: item.solved_at });
      itemsBySet.set(item.set_id, list);
    }
  }

  const setStates: SheetDailySetState[] = (dailySets || []).map((ds) => ({
    set_date: ds.set_date,
    items: (itemsBySet.get(ds.id) || []).map((it, idx) => ({
      position: idx,
      problem_id: "",
      canonical_id: "",
      solved_at: it.solved_at,
    })),
  }));

  // Fetch problem metadata (name, rating, tags) for solved problems. One entry per
  // canonical problem: a daily-set solve is also in user_problem_stats.
  const solvedItemsList: SolvedProblemItem[] = mergeSolvedItems(dailyItems, statsSolves);

  let problemMetaMap = new Map<
    string,
    { name: string; rating: number | null; tags: string[] }
  >();

  // Metadata only for solves inside the report window (the only ones the report reads),
  // fetched in chunks so no id is dropped (the old code kept an arbitrary first 500).
  const recentIds = Array.from(
    new Set(
      solvedItemsList
        .filter((it) => it.solved_at !== null && Date.parse(it.solved_at) >= Date.parse(solvesSinceIso))
        .map((it) => it.problem_id)
    )
  );
  for (let i = 0; i < recentIds.length; i += PROBLEM_META_CHUNK) {
    const chunk = recentIds.slice(i, i + PROBLEM_META_CHUNK);
    const { data: probRows, error: probErr } = await admin
      .from("problems")
      .select("id, name, rating, tags")
      .in("id", chunk);
    if (probErr) {
      throw new Error(`Weekly report problem metadata read failed: ${probErr.message}`);
    }
    for (const pr of probRows || []) {
      problemMetaMap.set(pr.id, {
        name: pr.name,
        rating: pr.rating,
        tags: pr.tags || [],
      });
    }
  }

  const enrichedItems: SolvedProblemItem[] = solvedItemsList.map((it) => {
    const meta = problemMetaMap.get(it.problem_id);
    return {
      ...it,
      name: meta?.name || null,
      rating: meta?.rating ?? null,
      tags: meta?.tags || [],
    };
  });

  const now = new Date();
  const report = buildWeeklyReport(setStates, enrichedItems, now, timezone);

  // Sync and retrieve badges based on longestStreak
  const badges = await syncUserBadges(userId, report.longestStreak);

  return {
    report,
    badges,
    profile: {
      displayName: profile?.display_name || null,
      timezone,
      isPublic: Boolean(profile?.is_public),
    },
    linkedHandle: handleRow?.display_handle || handleRow?.handle || null,
  };
}
