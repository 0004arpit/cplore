import { createClient } from "@supabase/supabase-js";
import { getAdminClient } from "../lib/supabase/admin";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

async function main() {
  console.log("=== Starting Live Sheets & Daily Sets RLS Verification on DEV ===");
  const admin = getAdminClient();
  const timestamp = Date.now();

  const emailA = `test_sheets_a_${timestamp}@example.com`;
  const emailB = `test_sheets_b_${timestamp}@example.com`;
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

  console.log(`Created test users: User A (${userA.id}), User B (${userB.id})`);

  // Create client instances for User A and User B
  const clientA = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const clientB = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });

  const { data: signA, error: sErrA } = await clientA.auth.signInWithPassword({ email: emailA, password });
  if (sErrA) throw new Error("Client A sign-in failed: " + sErrA.message);

  const { data: signB, error: sErrB } = await clientB.auth.signInWithPassword({ email: emailB, password });
  if (sErrB) throw new Error("Client B sign-in failed: " + sErrB.message);

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, msg: string) {
    total++;
    if (!condition) {
      console.error(`[FAIL] ${msg}`);
      throw new Error(`Assertion failed: ${msg}`);
    } else {
      console.log(`[PASS] ${msg}`);
      passed++;
    }
  }

  try {
    // 1. User A creates Sheet 1
    const { data: sheetA, error: sheetAErr } = await clientA
      .from("sheets")
      .insert({
        user_id: userA.id,
        name: "User A Practice Sheet",
        filters: { rating_min: 1200, rating_max: 1400 },
        problems_per_day: 5,
      })
      .select()
      .single();

    assert(!sheetAErr && Boolean(sheetA), "User A can insert own sheet");

    // 2. User B cannot read User A's sheet
    const { data: bReadA } = await clientB.from("sheets").select("*").eq("id", sheetA.id);
    assert(bReadA?.length === 0, "User B cannot read User A's sheet (RLS isolated)");

    // 3. User B cannot update User A's sheet
    const { error: bUpdAErr } = await clientB
      .from("sheets")
      .update({ name: "Hacked Sheet" })
      .eq("id", sheetA.id);
    // RLS with check fails or returns 0 rows updated
    const { data: checkSheetA } = await clientA.from("sheets").select("name").eq("id", sheetA.id).single();
    assert(checkSheetA?.name === "User A Practice Sheet", "User B cannot update User A's sheet");

    // 4. User B cannot delete User A's sheet
    await clientB.from("sheets").delete().eq("id", sheetA.id);
    const { data: checkSheetA2 } = await clientA.from("sheets").select("id").eq("id", sheetA.id).single();
    assert(checkSheetA2?.id === sheetA.id, "User B cannot delete User A's sheet");

    // 5. User A client cannot insert directly into daily_sets (server-only insert)
    const { error: insSetErr } = await clientA.from("daily_sets").insert({
      sheet_id: sheetA.id,
      user_id: userA.id,
      set_date: "2026-11-24",
      tz: "UTC",
      seed: "client-fake-seed",
    });
    assert(Boolean(insSetErr), `Client A denied on direct daily_sets insert - ${insSetErr?.code || insSetErr?.message}`);

    // 6. User A client cannot delete directly from daily_sets
    const { error: delSetErr } = await clientA.from("daily_sets").delete().eq("sheet_id", sheetA.id);
    assert(Boolean(delSetErr), `Client A denied on direct daily_sets delete - ${delSetErr?.code || delSetErr?.message}`);

    // 7. User A client cannot insert directly into daily_set_items
    const { error: insItemErr } = await clientA.from("daily_set_items").insert({
      set_id: 1,
      sheet_id: sheetA.id,
      user_id: userA.id,
      position: 1,
      problem_id: "cf:1A",
      canonical_id: "1A",
    });
    assert(Boolean(insItemErr), `Client A denied on direct daily_set_items insert - ${insItemErr?.code || insItemErr?.message}`);

    // 8. Server creates a daily set and item via create_daily_set RPC
    // Get candidate problems from catalog
    const { data: sampleProbs } = await admin
      .from("problems")
      .select("id, canonical_id")
      .limit(6);

    if (!sampleProbs || sampleProbs.length < 5) {
      throw new Error("Expected at least 5 problems in DEV database");
    }

    const { data: newSetId, error: rpcErr } = await admin.rpc("create_daily_set", {
      p_sheet: sheetA.id,
      p_user: userA.id,
      p_date: "2026-11-24",
      p_tz: "UTC",
      p_seed: "test-seed-12345",
      p_loosened: [],
      p_short_by: 0,
      p_problem_ids: [sampleProbs[0].id, sampleProbs[1].id],
    });

    assert(!rpcErr && Boolean(newSetId), `Server creates daily set via RPC (id=${newSetId})`);

    // 9. User A client can read own daily set and items
    const { data: userASets } = await clientA.from("daily_sets").select("*").eq("id", newSetId);
    assert(userASets?.length === 1, "User A can read own daily set");

    const { data: userAItems } = await clientA.from("daily_set_items").select("*").eq("set_id", newSetId);
    assert(userAItems?.length === 2, "User A can read own daily set items");

    // 10. User B cannot read User A's daily set or items
    const { data: userBSets } = await clientB.from("daily_sets").select("*").eq("id", newSetId);
    assert(userBSets?.length === 0, "User B cannot read User A's daily set (RLS isolated)");

    const { data: userBItems } = await clientB.from("daily_set_items").select("*").eq("set_id", newSetId);
    assert(userBItems?.length === 0, "User B cannot read User A's daily set items (RLS isolated)");

    // 11. User A client cannot update solved_at column on daily_set_items (server only)
    const itemId = userAItems![0].id;
    const { error: updSolvedErr } = await clientA
      .from("daily_set_items")
      .update({ solved_at: new Date().toISOString() })
      .eq("id", itemId);
    assert(Boolean(updSolvedErr), `Client A denied on updating solved_at column - ${updSolvedErr?.code || updSolvedErr?.message}`);

    // 12. User A client CAN update note on daily_set_items (permitted column)
    const { error: updNoteErr } = await clientA
      .from("daily_set_items")
      .update({ note: "Good DP problem to review" })
      .eq("id", itemId);
    assert(!updNoteErr, "Client A can update note column on own daily set item");

    // 13. User B cannot update note on User A's item
    await clientB.from("daily_set_items").update({ note: "Hacked note" }).eq("id", itemId);
    const { data: checkItem } = await clientA.from("daily_set_items").select("note").eq("id", itemId).single();
    assert(checkItem?.note === "Good DP problem to review", "User B cannot update note on User A's item");

    // 14. Server-only table sheet_swapped is denied to clients
    const { error: swappedErr } = await clientA.from("sheet_swapped").select("*");
    assert(Boolean(swappedErr), `Client denied on server-only table sheet_swapped - ${swappedErr?.code}`);

    // 15. Unique constraint (sheet_id, set_date): second set on same date returns null from create_daily_set
    const { data: raceSetId, error: raceRpcErr } = await admin.rpc("create_daily_set", {
      p_sheet: sheetA.id,
      p_user: userA.id,
      p_date: "2026-11-24", // Same date
      p_tz: "UTC",
      p_seed: "test-seed-duplicate",
      p_loosened: [],
      p_short_by: 0,
      p_problem_ids: [sampleProbs[0].id],
    });
    assert(!raceRpcErr && raceSetId === null, "Second create_daily_set on same date returns null (ON CONFLICT DO NOTHING)");

    // 16. Parallel double set creation race test
    const sheet2Res = await clientA
      .from("sheets")
      .insert({
        user_id: userA.id,
        name: "Sheet for Race Test",
        filters: {},
      })
      .select()
      .single();
    const sheetRaceId = sheet2Res.data.id;

    const [resRace1, resRace2] = await Promise.all([
      admin.rpc("create_daily_set", {
        p_sheet: sheetRaceId,
        p_user: userA.id,
        p_date: "2026-11-25",
        p_tz: "UTC",
        p_seed: "seed-race-1",
        p_loosened: [],
        p_short_by: 0,
        p_problem_ids: [sampleProbs[0].id],
      }),
      admin.rpc("create_daily_set", {
        p_sheet: sheetRaceId,
        p_user: userA.id,
        p_date: "2026-11-25",
        p_tz: "UTC",
        p_seed: "seed-race-2",
        p_loosened: [],
        p_short_by: 0,
        p_problem_ids: [sampleProbs[0].id],
      }),
    ]);

    const wonCount = (resRace1.data !== null ? 1 : 0) + (resRace2.data !== null ? 1 : 0);
    assert(wonCount === 1, `Parallel create_daily_set race test: exactly 1 won (${resRace1.data}, ${resRace2.data})`);

    const { count: raceSetCount } = await admin
      .from("daily_sets")
      .select("id", { count: "exact", head: true })
      .eq("sheet_id", sheetRaceId)
      .eq("set_date", "2026-11-25");
    assert(raceSetCount === 1, "Exactly 1 set row created under parallel race");

    // 17. Atomic swap: call swap_item RPC
    const { error: swapErr } = await admin.rpc("swap_item", {
      p_item: itemId,
      p_user: userA.id,
      p_new_problem: sampleProbs[2].id,
    });
    assert(!swapErr, "Server swaps unsolved item via swap_item RPC");

    // Verify swap result: problem changed, note cleared, swaps_used incremented
    const { data: swappedSet } = await admin.from("daily_sets").select("swaps_used").eq("id", newSetId).single();
    assert(swappedSet?.swaps_used === 1, "swaps_used incremented to 1");

    const { data: swappedItem } = await admin.from("daily_set_items").select("problem_id, note").eq("id", itemId).single();
    assert(swappedItem?.problem_id === sampleProbs[2].id && swappedItem?.note === null, "Item updated to new problem and note cleared");

    // 18. Second swap reaches limit 2
    const { error: swap2Err } = await admin.rpc("swap_item", {
      p_item: itemId,
      p_user: userA.id,
      p_new_problem: sampleProbs[3].id,
    });
    assert(!swap2Err, "Second swap succeeds with new problem");
    const { data: swappedSet2 } = await admin.from("daily_sets").select("swaps_used").eq("id", newSetId).single();
    assert(swappedSet2?.swaps_used === 2, "swaps_used reached maximum 2");

    // 19. Third swap fails with check violation or exception
    const { error: thirdSwapErr } = await admin.rpc("swap_item", {
      p_item: itemId,
      p_user: userA.id,
      p_new_problem: sampleProbs[4].id,
    });
    assert(Boolean(thirdSwapErr), `Third swap blocked by check constraint (max 2) - ${thirdSwapErr?.message}`);

    // 20. Cap constraint: max 10 sheets per user
    console.log("Testing 10-sheet row cap constraint...");
    // Currently User A has 2 sheets
    for (let s = 3; s <= 10; s++) {
      const { error: sErr } = await clientA.from("sheets").insert({
        user_id: userA.id,
        name: `Sheet ${s}`,
        filters: {},
      });
      if (sErr) throw new Error(`Insert sheet ${s} failed: ${sErr.message}`);
    }

    // 11th sheet must fail
    const { error: capErr } = await clientA.from("sheets").insert({
      user_id: userA.id,
      name: "Sheet 11 (Overflow)",
      filters: {},
    });
    assert(Boolean(capErr) && capErr!.message.includes("row limit reached"), `11th sheet blocked by row cap - ${capErr?.message}`);

    // 21. Account Deletion Cascade: deleting User A wipes all their sheets, sets, items
    console.log("Testing account deletion cascade on Phase 6 tables...");
    // User B creates a sheet to verify non-interference
    const { data: sheetB } = await clientB.from("sheets").insert({
      user_id: userB.id,
      name: "User B Sheet",
      filters: {},
    }).select().single();

    // Delete User A
    const { error: delUserErr } = await admin.auth.admin.deleteUser(userA.id);
    assert(!delUserErr, "Admin deletes User A account");

    // Verify all User A rows cascaded
    const { count: sheetsCountA } = await admin.from("sheets").select("id", { count: "exact", head: true }).eq("user_id", userA.id);
    const { count: setsCountA } = await admin.from("daily_sets").select("id", { count: "exact", head: true }).eq("user_id", userA.id);
    const { count: itemsCountA } = await admin.from("daily_set_items").select("id", { count: "exact", head: true }).eq("user_id", userA.id);

    assert(sheetsCountA === 0 && setsCountA === 0 && itemsCountA === 0, "User A rows completely cascaded across sheets, daily_sets, and daily_set_items");

    // Verify User B row remains intact
    const { data: checkSheetB } = await clientB.from("sheets").select("id").eq("id", sheetB!.id).single();
    assert(checkSheetB?.id === sheetB!.id, "User B sheet remains completely intact and unaffected");

  } finally {
    // Cleanup User A and User B
    await admin.auth.admin.deleteUser(userA.id).catch(() => {});
    await admin.auth.admin.deleteUser(userB.id).catch(() => {});
    console.log(`Cleaned up test users`);
  }

  console.log(`\n=== Verification Summary: ${passed}/${total} Passed ===`);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
