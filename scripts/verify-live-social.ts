import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing Supabase credentials in environment.");
  process.exit(1);
}

async function main() {
  console.log("=== Starting Live Social & Community RLS Verification on DEV ===");
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const timestamp = Date.now();

  const emailA = `test_social_a_${timestamp}@example.com`;
  const emailB = `test_social_b_${timestamp}@example.com`;
  const emailC = `test_social_c_${timestamp}@example.com`;
  const password = "Password123!SecureTest";

  // Create User A, User B, User C
  const { data: uA, error: errA } = await admin.auth.admin.createUser({
    email: emailA,
    password,
    email_confirm: true,
  });
  if (errA || !uA?.user) throw new Error("Failed to create User A: " + errA?.message);
  const userA = uA.user;

  const { data: uB, error: errB } = await admin.auth.admin.createUser({
    email: emailB,
    password,
    email_confirm: true,
  });
  if (errB || !uB?.user) throw new Error("Failed to create User B: " + errB?.message);
  const userB = uB.user;

  const { data: uC, error: errC } = await admin.auth.admin.createUser({
    email: emailC,
    password,
    email_confirm: true,
  });
  if (errC || !uC?.user) throw new Error("Failed to create User C: " + errC?.message);
  const userC = uC.user;

  console.log(`Created test users: User A (${userA.id}), User B (${userB.id}), User C (${userC.id})`);

  // Create client instances for User A, User B, User C
  const clientA = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const clientB = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const clientC = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });

  const { error: sErrA } = await clientA.auth.signInWithPassword({ email: emailA, password });
  if (sErrA) throw new Error("Client A sign-in failed: " + sErrA.message);

  const { error: sErrB } = await clientB.auth.signInWithPassword({ email: emailB, password });
  if (sErrB) throw new Error("Client B sign-in failed: " + sErrB.message);

  const { error: sErrC } = await clientC.auth.signInWithPassword({ email: emailC, password });
  if (sErrC) throw new Error("Client C sign-in failed: " + sErrC.message);

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, msg: string) {
    total++;
    if (!condition) {
      console.error(`❌ FAIL: ${msg}`);
      throw new Error(`Assertion failed: ${msg}`);
    }
    passed++;
    console.log(`✓ PASS: ${msg}`);
  }

  try {
    // 1. Column-level UPDATE grant on profiles: is_public
    console.log("\n--- Checking column-level UPDATE grant on profiles ---");
    const { error: pubUpdateErr } = await clientA
      .from("profiles")
      .update({ is_public: true })
      .eq("id", userA.id);
    assert(!pubUpdateErr, "Client A can update own is_public column");

    const { data: profA } = await clientA.from("profiles").select("is_public").eq("id", userA.id).single();
    assert(profA?.is_public === true, "User A profile shows is_public = true");

    // Attempt forbidden column update (e.g. id)
    const { error: idUpdateErr } = await clientA
      .from("profiles")
      .update({ id: userB.id })
      .eq("id", userA.id);
    assert(Boolean(idUpdateErr), "Client A update on forbidden column id is blocked");

    // 2. Direct client writes to friendships rejected (42501)
    console.log("\n--- Checking client write restrictions on friendships ---");
    const { error: directFriendInsert } = await clientA.from("friendships").insert({
      user_id: userA.id,
      friend_id: userB.id,
      status: "accepted",
    });
    assert(
      Boolean(directFriendInsert) && (directFriendInsert as any).code === "42501",
      `Direct client INSERT on friendships rejected with 42501 (${(directFriendInsert as any)?.code})`
    );

    const { error: directFriendUpdate } = await clientA
      .from("friendships")
      .update({ status: "accepted" })
      .eq("user_id", userA.id);
    assert(
      Boolean(directFriendUpdate) && (directFriendUpdate as any).code === "42501",
      `Direct client UPDATE on friendships rejected with 42501 (${(directFriendUpdate as any)?.code})`
    );

    const { error: directFriendDelete } = await clientA
      .from("friendships")
      .delete()
      .eq("user_id", userA.id);
    assert(
      Boolean(directFriendDelete) && (directFriendDelete as any).code === "42501",
      `Direct client DELETE on friendships rejected with 42501 (${(directFriendDelete as any)?.code})`
    );

    // 3. Direct client writes to badges rejected (42501)
    console.log("\n--- Checking client write restrictions on badges ---");
    const { error: directBadgeInsert } = await clientA.from("badges").insert({
      user_id: userA.id,
      kind: "streak_7",
    });
    assert(
      Boolean(directBadgeInsert) && (directBadgeInsert as any).code === "42501",
      `Direct client INSERT on badges rejected with 42501 (${(directBadgeInsert as any)?.code})`
    );

    const { error: directBadgeUpdate } = await clientA
      .from("badges")
      .update({ kind: "streak_365" })
      .eq("user_id", userA.id);
    assert(
      Boolean(directBadgeUpdate) && (directBadgeUpdate as any).code === "42501",
      `Direct client UPDATE on badges rejected with 42501 (${(directBadgeUpdate as any)?.code})`
    );

    const { error: directBadgeDelete } = await clientA
      .from("badges")
      .delete()
      .eq("user_id", userA.id);
    assert(
      Boolean(directBadgeDelete) && (directBadgeDelete as any).code === "42501",
      `Direct client DELETE on badges rejected with 42501 (${(directBadgeDelete as any)?.code})`
    );

    // 4. Server-role write on friendships & badges succeeds
    console.log("\n--- Server-role writes on friendships & badges ---");
    const { error: adminFriendInsert } = await admin.from("friendships").insert({
      user_id: userA.id,
      friend_id: userB.id,
      status: "pending",
    });
    assert(!adminFriendInsert, "Admin can insert into friendships");

    const { error: adminBadgeInsertA } = await admin.from("badges").insert({
      user_id: userA.id,
      kind: "streak_7",
    });
    assert(!adminBadgeInsertA, "Admin can insert badge for User A");

    const { error: adminBadgeInsertB } = await admin.from("badges").insert({
      user_id: userB.id,
      kind: "streak_30",
    });
    assert(!adminBadgeInsertB, "Admin can insert badge for User B");

    // 5. RLS Read Isolation on friendships
    console.log("\n--- Checking RLS Read Isolation on friendships ---");
    const { data: readFriendsA } = await clientA.from("friendships").select("*");
    assert(
      readFriendsA !== null && readFriendsA.length === 1 && readFriendsA[0].friend_id === userB.id,
      "Client A can see friendship involving User A"
    );

    const { data: readFriendsB } = await clientB.from("friendships").select("*");
    assert(
      readFriendsB !== null && readFriendsB.length === 1 && readFriendsB[0].user_id === userA.id,
      "Client B can see friendship involving User B"
    );

    const { data: readFriendsC } = await clientC.from("friendships").select("*");
    assert(
      readFriendsC !== null && readFriendsC.length === 0,
      "Client C cannot see friendship between User A and User B (RLS isolation)"
    );

    // 6. RLS Read Isolation on badges
    console.log("\n--- Checking RLS Read Isolation on badges ---");
    const { data: readBadgesA } = await clientA.from("badges").select("*");
    assert(
      readBadgesA !== null && readBadgesA.length === 1 && readBadgesA[0].kind === "streak_7",
      "Client A can see own streak_7 badge"
    );

    const { data: readBadgesB } = await clientB.from("badges").select("*");
    assert(
      readBadgesB !== null && readBadgesB.length === 1 && readBadgesB[0].kind === "streak_30",
      "Client B can see own streak_30 badge"
    );

    const { data: readBadgesC } = await clientC.from("badges").select("*");
    assert(
      readBadgesC !== null && readBadgesC.length === 0,
      "Client C cannot see any badges of User A or User B (RLS isolation)"
    );

    // 7. Security Definer RPC Gate: client direct call rejected (42501)
    console.log("\n--- Checking RPC execution gate ---");
    const { data: rpcClientA, error: rpcErrA } = await clientA.rpc("get_friends_leaderboard", {
      p_user: userA.id,
    });
    assert(
      Boolean(rpcErrA) && (rpcErrA as any).code === "42501",
      `Client direct call to get_friends_leaderboard rejected with 42501 (${(rpcErrA as any)?.code})`
    );

    // 8. Server-role RPC Execution & Opt-In Privacy Logic
    console.log("\n--- Checking Server-Role get_friends_leaderboard & Opt-In Privacy ---");
    // Initially: User A is public, User B is private (default false). Friendship is pending.
    const { data: lbInitial, error: lbErr1 } = await admin.rpc("get_friends_leaderboard", {
      p_user: userA.id,
    });
    assert(!lbErr1, "Admin executes get_friends_leaderboard RPC");
    assert(
      lbInitial.length === 1 && lbInitial[0].user_id === userA.id,
      "Only User A is in leaderboard (User B excluded while friendship is pending)"
    );

    // Now accept friendship, but User B is still private (is_public = false)
    await admin.from("friendships").update({ status: "accepted" }).eq("user_id", userA.id).eq("friend_id", userB.id);

    const { data: lbAcceptedPrivate } = await admin.rpc("get_friends_leaderboard", {
      p_user: userA.id,
    });
    assert(
      lbAcceptedPrivate.length === 1 && lbAcceptedPrivate[0].user_id === userA.id,
      "User B excluded from leaderboard while is_public = false despite accepted friendship"
    );

    // Now User B opts in: is_public = true
    await admin.from("profiles").update({ is_public: true }).eq("id", userB.id);

    // Link a handle for User B
    await admin.from("linked_handles").insert({
      user_id: userB.id,
      platform: "codeforces",
      handle: "user_b_cf",
      display_handle: "User_B_CF",
      verified_at: new Date().toISOString(),
    });

    const { data: lbAcceptedPublic } = await admin.rpc("get_friends_leaderboard", {
      p_user: userA.id,
    });
    assert(
      lbAcceptedPublic.length === 2,
      "User B now appears on leaderboard after opting in (is_public = true)"
    );
    const userBEntry = lbAcceptedPublic.find((e: any) => e.user_id === userB.id);
    assert(userBEntry?.handle === "User_B_CF", "User B handle populated correctly on leaderboard");

    // 9. Cascade Deletion Check
    console.log("\n--- Checking Account Deletion Cascade ---");
    const { error: delUserAErr } = await admin.auth.admin.deleteUser(userA.id);
    assert(!delUserAErr, "Admin deletes User A account");

    // Verify all User A rows in friendships and badges are wiped
    const { count: friendCountA } = await admin
      .from("friendships")
      .select("user_id", { count: "exact", head: true })
      .or(`user_id.eq.${userA.id},friend_id.eq.${userA.id}`);
    const { count: badgeCountA } = await admin
      .from("badges")
      .select("user_id", { count: "exact", head: true })
      .eq("user_id", userA.id);

    assert(friendCountA === 0, "Friendships involving User A completely cascaded to 0");
    assert(badgeCountA === 0, "Badges of User A completely cascaded to 0");

    // Verify User B's badge remains intact
    const { data: checkBadgeB } = await clientB.from("badges").select("*").eq("user_id", userB.id);
    assert(
      checkBadgeB !== null && checkBadgeB.length === 1 && checkBadgeB[0].kind === "streak_30",
      "User B's badge remains completely intact after User A deletion"
    );

  } finally {
    // Cleanup remaining test users
    await admin.auth.admin.deleteUser(userA.id).catch(() => {});
    await admin.auth.admin.deleteUser(userB.id).catch(() => {});
    await admin.auth.admin.deleteUser(userC.id).catch(() => {});
    console.log("Test users cleanup completed.");
  }

  console.log(`\n=== Verification Summary: ${passed}/${total} Assertions PASSED ===`);
}

main().catch((err) => {
  console.error("FATAL ERROR in verify-live-social.ts:", err);
  process.exit(1);
});
