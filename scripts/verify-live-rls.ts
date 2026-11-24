/**
 * Live Database RLS & Ownership Verification Script
 * Validates Track A: A4 (Two-user RLS), A5 (claim_handle), and A6 (Account Deletion)
 * against DEV Supabase without mock bypasses.
 */
import { getAdminClient } from "../lib/supabase/admin";
import { createClient } from "@supabase/supabase-js";

interface TestReport {
  name: string;
  passed: boolean;
  details?: string;
}

const reports: TestReport[] = [];

function record(name: string, passed: boolean, details?: string) {
  reports.push({ name, passed, details });
  const status = passed ? "PASS" : "FAIL";
  console.log(`[${status}] ${name}${details ? ` - ${details}` : ""}`);
}

async function main() {
  console.log("=== Starting Live RLS & Ownership Verification on DEV ===");
  const admin = getAdminClient();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  const timestamp = Date.now();
  const emailA = `test_rls_a_${timestamp}@example.com`;
  const emailB = `test_rls_b_${timestamp}@example.com`;
  const password = "Password123!SecureTest";

  // Create User A and User B
  const { data: userARes, error: errA } = await admin.auth.admin.createUser({
    email: emailA,
    password,
    email_confirm: true,
  });
  if (errA || !userARes?.user) throw new Error("Failed to create User A: " + errA?.message);
  const userA = userARes.user;

  const { data: userBRes, error: errB } = await admin.auth.admin.createUser({
    email: emailB,
    password,
    email_confirm: true,
  });
  if (errB || !userBRes?.user) throw new Error("Failed to create User B: " + errB?.message);
  const userB = userBRes.user;

  try {
    // Authenticate Client A and Client B
    const clientA = createClient(url, anonKey, { auth: { persistSession: false } });
    const { error: signErrA } = await clientA.auth.signInWithPassword({ email: emailA, password });
    if (signErrA) throw new Error("Client A sign-in failed: " + signErrA.message);

    const clientB = createClient(url, anonKey, { auth: { persistSession: false } });
    const { error: signErrB } = await clientB.auth.signInWithPassword({ email: emailB, password });
    if (signErrB) throw new Error("Client B sign-in failed: " + signErrB.message);

    const clientAnon = createClient(url, anonKey, { auth: { persistSession: false } });

    // -------------------------------------------------------------
    // A4.1: Profiles RLS Isolation
    // -------------------------------------------------------------
    // User A can read their own profile
    const { data: profA } = await clientA.from("profiles").select("*").eq("id", userA.id).maybeSingle();
    record("User A can read own profile", profA?.id === userA.id);

    // User A cannot read User B's profile
    const { data: profBForA } = await clientA.from("profiles").select("*").eq("id", userB.id).maybeSingle();
    record("User A cannot read User B profile", profBForA === null);

    // User A cannot update User B's profile
    const { data: updatedBProfile } = await clientA
      .from("profiles")
      .update({ display_name: "HackedByA" })
      .eq("id", userB.id)
      .select();
    record("User A cannot update User B profile", !updatedBProfile || updatedBProfile.length === 0);

    // -------------------------------------------------------------
    // A4.2: Problem Notes RLS Isolation
    // -------------------------------------------------------------
    // User B creates a note
    const { error: noteBInsertErr } = await clientB.from("problem_notes").insert({
      user_id: userB.id,
      problem_id: "cf:1000:A",
      status: "todo",
      note: "User B Secret Note",
    });
    record("User B can insert own problem note", noteBInsertErr === null);

    // User A cannot read User B's note
    const { data: notesForA } = await clientA.from("problem_notes").select("*").eq("user_id", userB.id);
    record("User A cannot read User B problem note", Array.isArray(notesForA) && notesForA.length === 0);

    // User A cannot update User B's note
    const { data: updatedBNote } = await clientA
      .from("problem_notes")
      .update({ note: "Hacked Note" })
      .eq("user_id", userB.id)
      .select();
    record("User A cannot update User B problem note", !updatedBNote || updatedBNote.length === 0);

    // User A cannot delete User B's note
    const { data: deletedBNote } = await clientA
      .from("problem_notes")
      .delete()
      .eq("user_id", userB.id)
      .select();
    record("User A cannot delete User B problem note", !deletedBNote || deletedBNote.length === 0);

    // User A cannot spoof user_id to insert on behalf of User B
    const { error: spoofNoteErr } = await clientA.from("problem_notes").insert({
      user_id: userB.id,
      problem_id: "cf:1000:B",
      status: "done",
      note: "Spoofed Note",
    });
    record("User A cannot insert problem note for User B (with check violation)", spoofNoteErr !== null);

    // -------------------------------------------------------------
    // A4.3: Filter Presets RLS Isolation
    // -------------------------------------------------------------
    const { data: presetBInsert, error: presetBInsertErr } = await clientB
      .from("filter_presets")
      .insert({ user_id: userB.id, name: "Preset B", filters: { division: "div2" } })
      .select("id")
      .single();
    record("User B can insert own filter preset", presetBInsertErr === null);

    // User A cannot read User B's preset
    const { data: presetsForA } = await clientA.from("filter_presets").select("*").eq("user_id", userB.id);
    record("User A cannot read User B filter preset", Array.isArray(presetsForA) && presetsForA.length === 0);

    // User A cannot delete User B's preset
    const { data: deletedBPreset } = await clientA
      .from("filter_presets")
      .delete()
      .eq("id", presetBInsert?.id)
      .select();
    record("User A cannot delete User B filter preset", !deletedBPreset || deletedBPreset.length === 0);

    // User A cannot insert preset for User B
    const { error: spoofPresetErr } = await clientA
      .from("filter_presets")
      .insert({ user_id: userB.id, name: "Spoofed Preset", filters: {} });
    record("User A cannot insert filter preset for User B", spoofPresetErr !== null);

    // -------------------------------------------------------------
    // A4.4: Telegram Links & Stats RLS Isolation
    // -------------------------------------------------------------
    // Admin inserts a telegram link for User B
    const { error: tgInsertErr } = await admin.from("telegram_links").insert({
      user_id: userB.id,
      chat_id: 88888888 + (timestamp % 100000),
    });
    record("Admin can insert telegram link for User B", tgInsertErr === null);

    // User A cannot read User B's telegram link
    const { data: tgForA } = await clientA.from("telegram_links").select("*").eq("user_id", userB.id);
    record("User A cannot read User B telegram link", Array.isArray(tgForA) && tgForA.length === 0);

    // User A cannot update or delete User B's telegram link
    const { data: deletedTg } = await clientA.from("telegram_links").delete().eq("user_id", userB.id).select();
    record("User A cannot delete User B telegram link", !deletedTg || deletedTg.length === 0);

    // -------------------------------------------------------------
    // A4.5: Server-Only Tables Denied to Authenticated Clients & Anon
    // -------------------------------------------------------------
    const serverOnlyTables = [
      "handle_challenges",
      "telegram_link_tokens",
      "notifications_sent",
      "handle_cache",
      "sync_state",
    ];

    for (const table of serverOnlyTables) {
      const { data: authData, error: authErr } = await clientA.from(table).select("*").limit(1);
      record(
        `Client A denied on server-only table '${table}'`,
        authErr !== null || (Array.isArray(authData) && authData.length === 0),
        authErr ? `code ${authErr.code}` : "0 rows returned"
      );

      const { data: anonData, error: anonErr } = await clientAnon.from(table).select("*").limit(1);
      record(
        `Anon denied on server-only table '${table}'`,
        anonErr !== null || (Array.isArray(anonData) && anonData.length === 0),
        anonErr ? `code ${anonErr.code}` : "0 rows returned"
      );
    }

    // -------------------------------------------------------------
    // A4.6: Forbidden Profile Columns Not Updatable
    // -------------------------------------------------------------
    // profiles_update grant only permits: display_name, timezone, alerts_enabled, alert_hour, alert_one_hour_before, alert_divisions
    // Attempting to update 'id' must fail with permission denied (42501)
    const { error: idUpdateErr } = await clientA
      .from("profiles")
      .update({ id: userB.id } as any)
      .eq("id", userA.id);
    record(
      "Client cannot update forbidden column 'id' on profiles",
      idUpdateErr !== null && idUpdateErr.code === "42501",
      idUpdateErr ? `code ${idUpdateErr.code} ${idUpdateErr.message}` : "unexpected success"
    );

    // Permitted columns update succeeds
    const { error: permittedUpdateErr } = await clientA
      .from("profiles")
      .update({ display_name: "Alice Valid", timezone: "Europe/London", alerts_enabled: true })
      .eq("id", userA.id);
    record("Client can update permitted columns on profiles", permittedUpdateErr === null);

    // -------------------------------------------------------------
    // A4.7: Direct Invocations of claim_handle and handle_new_user Denied
    // -------------------------------------------------------------
    const { error: rpcClaimErr } = await clientA.rpc("claim_handle", {
      p_user: userA.id,
      p_platform: "codeforces",
      p_handle: "hacked",
      p_display: "Hacked",
    });
    record(
      "Authenticated client cannot call claim_handle directly",
      rpcClaimErr !== null,
      rpcClaimErr ? `code ${rpcClaimErr.code} ${rpcClaimErr.message}` : "unexpected success"
    );

    const { error: rpcNewUserErr } = await clientA.rpc("handle_new_user");
    record(
      "Authenticated client cannot call handle_new_user directly",
      rpcNewUserErr !== null,
      rpcNewUserErr ? `code ${rpcNewUserErr.code} ${rpcNewUserErr.message}` : "unexpected success"
    );

    // -------------------------------------------------------------
    // A4.8: Row Caps: 30 Presets Cap (31st Fails)
    // -------------------------------------------------------------
    const bulkPresets = [];
    for (let i = 1; i <= 30; i++) {
      bulkPresets.push({
        user_id: userA.id,
        name: `Cap Preset ${i}`,
        filters: { idx: i },
      });
    }
    const { error: bulkInsertErr } = await clientA.from("filter_presets").insert(bulkPresets);
    record("User A inserts up to 30 presets", bulkInsertErr === null);

    // Attempt 31st preset
    const { error: capErr } = await clientA.from("filter_presets").insert({
      user_id: userA.id,
      name: "Cap Preset 31 (Over Limit)",
      filters: { idx: 31 },
    });
    record(
      "31st filter preset blocked by trigger limit",
      capErr !== null && capErr.message.includes("row limit reached"),
      capErr ? capErr.message : "unexpected success"
    );

    // -------------------------------------------------------------
    // A4.9: Anon Public Reads
    // -------------------------------------------------------------
    const { data: anonContests, error: anonContestsErr } = await clientAnon.from("contests").select("id").limit(1);
    record("Anon can read contests table", anonContestsErr === null && Array.isArray(anonContests));

    const { data: anonProblems, error: anonProblemsErr } = await clientAnon.from("problems").select("id").limit(1);
    record("Anon can read problems table", anonProblemsErr === null && Array.isArray(anonProblems));

    const { data: anonProfiles, error: anonProfilesErr } = await clientAnon.from("profiles").select("*").limit(1);
    record(
      "Anon cannot read profiles table",
      anonProfilesErr !== null || (Array.isArray(anonProfiles) && anonProfiles.length === 0)
    );

    // -------------------------------------------------------------
    // A5: claim_handle Tests
    // -------------------------------------------------------------
    const testHandle = `live_claim_${timestamp % 100000}`;

    // User A claims testHandle
    const { error: claimAErr } = await admin.rpc("claim_handle", {
      p_user: userA.id,
      p_platform: "codeforces",
      p_handle: testHandle,
      p_display: "LiveClaimUser",
    });
    record("Admin claims handle for User A", claimAErr === null);

    // User A populates user_problem_stats
    const { error: statsInsertErr } = await admin.from("user_problem_stats").insert({
      user_id: userA.id,
      platform: "codeforces",
      problem_id: "cf:1000:A",
      first_attempt_at: new Date().toISOString(),
      attempts: 1,
    });
    record("User A has problem stats row", statsInsertErr === null);

    // Transfer ownership to User B
    const { error: transferErr } = await admin.rpc("claim_handle", {
      p_user: userB.id,
      p_platform: "codeforces",
      p_handle: testHandle,
      p_display: "LiveClaimUser",
    });
    record("Ownership of handle transfers to User B", transferErr === null);

    // Verify User B is new owner
    const { data: handleRow } = await admin
      .from("linked_handles")
      .select("user_id, handle")
      .eq("handle", testHandle)
      .single();
    record("User B is current owner in linked_handles", handleRow?.user_id === userB.id);

    // Verify User A's old stats were cleaned up
    const { data: oldStats } = await admin
      .from("user_problem_stats")
      .select("*")
      .eq("user_id", userA.id)
      .eq("platform", "codeforces");
    record("User A stats wiped on handle ownership transfer", Array.isArray(oldStats) && oldStats.length === 0);

    // One handle per user: User B claims another handle
    const secondHandle = `second_claim_${timestamp % 100000}`;
    const { error: claimSecondErr } = await admin.rpc("claim_handle", {
      p_user: userB.id,
      p_platform: "codeforces",
      p_handle: secondHandle,
      p_display: "SecondClaimUser",
    });
    record("User B claims second handle", claimSecondErr === null);

    const { data: userBHandles } = await admin
      .from("linked_handles")
      .select("handle")
      .eq("user_id", userB.id);
    record(
      "Previous handle removed (enforces one handle per account)",
      Array.isArray(userBHandles) && userBHandles.length === 1 && userBHandles[0].handle === secondHandle
    );

    // Lowercase check constraint
    const { error: upperErr } = await admin.rpc("claim_handle", {
      p_user: userB.id,
      p_platform: "codeforces",
      p_handle: "UPPERCASE_HANDLE",
      p_display: "Upper",
    });
    record("Uppercase handle rejected by check constraint", upperErr !== null);

    // Parallel claims end consistent
    const parallelHandle = `parallel_${timestamp % 100000}`;
    const [claimP1, claimP2] = await Promise.allSettled([
      admin.rpc("claim_handle", {
        p_user: userA.id,
        p_platform: "codeforces",
        p_handle: parallelHandle,
        p_display: "Parallel",
      }),
      admin.rpc("claim_handle", {
        p_user: userB.id,
        p_platform: "codeforces",
        p_handle: parallelHandle,
        p_display: "Parallel",
      }),
    ]);
    const { data: parallelRows } = await admin
      .from("linked_handles")
      .select("user_id, handle")
      .eq("handle", parallelHandle);
    record(
      "Parallel claims end consistent (exactly one owner, no duplicate rows)",
      Array.isArray(parallelRows) && parallelRows.length === 1
    );

    // -------------------------------------------------------------
    // A6: Account Deletion Cascades Cleanly
    // -------------------------------------------------------------
    // Ensure User A has rows in profiles, linked_handles, problem_notes, filter_presets, telegram_links
    await admin.from("problem_notes").insert({
      user_id: userA.id,
      problem_id: "cf:1000:C",
      status: "todo",
      note: "Note before deletion",
    });
    await admin.from("telegram_links").insert({
      user_id: userA.id,
      chat_id: 77777777 + (timestamp % 100000),
    });

    // Delete User A via admin.auth.admin.deleteUser (matches DELETE /api/account/delete)
    const { error: delUserAErr } = await admin.auth.admin.deleteUser(userA.id);
    record("Admin deletes User A account", delUserAErr === null);

    // Check all User A rows are cascade deleted
    const [checkProfA, checkHandlesA, checkNotesA, checkPresetsA, checkTgA] = await Promise.all([
      admin.from("profiles").select("id").eq("id", userA.id),
      admin.from("linked_handles").select("user_id").eq("user_id", userA.id),
      admin.from("problem_notes").select("user_id").eq("user_id", userA.id),
      admin.from("filter_presets").select("user_id").eq("user_id", userA.id),
      admin.from("telegram_links").select("user_id").eq("user_id", userA.id),
    ]);

    const userAWiped =
      checkProfA.data?.length === 0 &&
      checkHandlesA.data?.length === 0 &&
      checkNotesA.data?.length === 0 &&
      checkPresetsA.data?.length === 0 &&
      checkTgA.data?.length === 0;

    record("User A rows completely cascaded and deleted across all tables", userAWiped);

    // Check User B rows are untouched
    const [checkProfB, checkNotesB, checkPresetsB] = await Promise.all([
      admin.from("profiles").select("id").eq("id", userB.id),
      admin.from("problem_notes").select("user_id").eq("user_id", userB.id),
      admin.from("filter_presets").select("user_id").eq("user_id", userB.id),
    ]);

    const userBIntact =
      (checkProfB.data?.length ?? 0) > 0 &&
      (checkNotesB.data?.length ?? 0) > 0 &&
      (checkPresetsB.data?.length ?? 0) > 0;

    record("User B rows remain completely intact and untouched", userBIntact);
  } finally {
    // Clean up User B
    await admin.auth.admin.deleteUser(userB.id);
    console.log("Cleaned up User B");
  }

  const passedCount = reports.filter((r) => r.passed).length;
  console.log(`\n=== Verification Summary: ${passedCount}/${reports.length} Passed ===`);
  if (passedCount !== reports.length) {
    throw new Error(`Some live verification tests failed (${reports.length - passedCount} failures)`);
  }
}

main().catch((err) => {
  console.error("FATAL in verify-live-rls:", err);
  process.exit(1);
});
