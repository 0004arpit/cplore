/**
 * Live Phase 6 Sheets Flow Verification against Next.js production server on DEV (B7).
 *
 * Verifies end-to-end:
 * 1. Sheet creation (POST /api/sheets)
 * 2. Lazy daily set generation (POST /api/sheets/[id]/daily)
 * 3. Daily set idempotency on repeated open (POST /api/sheets/[id]/daily)
 * 4. Item swapping up to 2 swaps (POST /api/sheets/[id]/swap)
 * 5. 3rd swap rejection (400 limit reached)
 * 6. Item note updating (PUT /api/sheets/[id]/items/[itemId]/note)
 * 7. Sheet retrieval with calculated streak metrics (GET /api/sheets/[id])
 * 8. Sheet deletion (DELETE /api/sheets/[id])
 * 9. Clean cleanup of test user
 */

import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const PORT = process.env.TEST_PORT || "3003";
const BASE_URL = process.env.TEST_URL || `http://localhost:${PORT}`;

const supabaseUrl: string = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const serviceRoleKey: string = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const anonKey: string = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || serviceRoleKey;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE credentials in environment.");
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  console.log(`Starting Phase 6 Live Flow Verification against ${BASE_URL}...`);

  const testEmail = `test_sheets_flow_${Date.now()}@example.com`;
  const testPassword = `SheetTestPass_${Date.now()}!`;

  // 1. Create test user in DEV Supabase
  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email: testEmail,
    password: testPassword,
    email_confirm: true,
  });

  if (authErr || !authData.user) {
    console.error("Failed to create test user:", authErr);
    process.exit(1);
  }

  const userId = authData.user.id;
  console.log(`Created test user: ${userId} (${testEmail})`);

  try {
    // 2. Sign in as test user via createServerClient to capture exact ssr cookies
    const cookiesMap = new Map<string, string>();
    const ssrClient = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll() {
          return Array.from(cookiesMap.entries()).map(([name, value]) => ({ name, value }));
        },
        setAll(cookiesToSet: Array<{ name: string; value: string }>) {
          cookiesToSet.forEach(({ name, value }) => cookiesMap.set(name, value));
        },
      },
    });

    const { data: sessionData, error: signInErr } = await ssrClient.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });

    if (signInErr || !sessionData.session) {
      throw new Error(`Failed to sign in as test user: ${signInErr?.message}`);
    }

    const token = sessionData.session.access_token;
    const cookieHeader = Array.from(cookiesMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      Origin: BASE_URL,
      Cookie: cookieHeader,
    };

    // Assertion 1: Create a sheet
    const createRes = await fetch(`${BASE_URL}/api/sheets`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "Test Practice Sheet",
        problems_per_day: 3,
        filters: {
          rating_min: 1000,
          rating_max: 1500,
        },
      }),
    });

    if (createRes.status !== 201) {
      const errText = await createRes.text();
      throw new Error(`Create sheet failed (${createRes.status}): ${errText}`);
    }

    const createJson = await createRes.json();
    const sheet = createJson.sheet;
    console.log(`[PASS] Assertion 1: Sheet created successfully (id: ${sheet.id}, name: "${sheet.name}")`);

    // Assertion 2: Lazy daily set generation on first open
    const dailyRes1 = await fetch(`${BASE_URL}/api/sheets/${sheet.id}/daily`, {
      method: "POST",
      headers,
    });

    if (dailyRes1.status !== 200) {
      const errText = await dailyRes1.text();
      throw new Error(`Generate daily set failed (${dailyRes1.status}): ${errText}`);
    }

    const dailyJson1 = await dailyRes1.json();
    const dailySet = dailyJson1.set;
    const items = dailyJson1.items;

    if (!dailySet || items.length === 0) {
      throw new Error("Daily set or items missing in response.");
    }
    console.log(`[PASS] Assertion 2: Lazy daily set generated (id: ${dailySet.id}, set_date: ${dailySet.set_date}, items: ${items.length})`);

    // Assertion 3: Idempotent second open returns existing set
    const dailyRes2 = await fetch(`${BASE_URL}/api/sheets/${sheet.id}/daily`, {
      method: "POST",
      headers,
    });

    const dailyJson2 = await dailyRes2.json();
    if (dailyJson2.set.id !== dailySet.id || dailyJson2.created === true) {
      throw new Error("Idempotent check failed: new set was created instead of returning existing set.");
    }
    console.log(`[PASS] Assertion 3: Second open is idempotent (set.id: ${dailyJson2.set.id}, created: false)`);

    // Assertion 4: Swap item 1
    const swapItem1 = items[0];
    const swapRes1 = await fetch(`${BASE_URL}/api/sheets/${sheet.id}/swap`, {
      method: "POST",
      headers,
      body: JSON.stringify({ itemId: swapItem1.id }),
    });

    if (swapRes1.status !== 200) {
      const errText = await swapRes1.text();
      throw new Error(`Swap 1 failed (${swapRes1.status}): ${errText}`);
    }

    const swapJson1 = await swapRes1.json();
    console.log(`[PASS] Assertion 4: Item 1 swapped (old: ${swapItem1.problem_id} -> new: ${swapJson1.newProblemId})`);

    // Assertion 5: Swap item 2 (swaps_used becomes 2)
    const swapItem2 = items[1];
    const swapRes2 = await fetch(`${BASE_URL}/api/sheets/${sheet.id}/swap`, {
      method: "POST",
      headers,
      body: JSON.stringify({ itemId: swapItem2.id }),
    });

    if (swapRes2.status !== 200) {
      const errText = await swapRes2.text();
      throw new Error(`Swap 2 failed (${swapRes2.status}): ${errText}`);
    }
    console.log(`[PASS] Assertion 5: Item 2 swapped (swaps_used now at limit: 2)`);

    // Assertion 6: Swap 3 must be blocked (max 2 swaps)
    const swapItem3 = items[2];
    const swapRes3 = await fetch(`${BASE_URL}/api/sheets/${sheet.id}/swap`, {
      method: "POST",
      headers,
      body: JSON.stringify({ itemId: swapItem3.id }),
    });

    if (swapRes3.status !== 400) {
      throw new Error(`Swap 3 should have returned 400 Bad Request, got ${swapRes3.status}`);
    }
    console.log(`[PASS] Assertion 6: Swap 3 blocked with 400 Bad Request (max 2 swaps limit enforced)`);

    // Assertion 7: Update note on item
    const noteRes = await fetch(`${BASE_URL}/api/sheets/${sheet.id}/items/${swapItem3.id}/note`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ note: "Need to review segment tree trick" }),
    });

    if (noteRes.status !== 200) {
      const errText = await noteRes.text();
      throw new Error(`Update note failed (${noteRes.status}): ${errText}`);
    }
    console.log(`[PASS] Assertion 7: Item note updated successfully`);

    // Assertion 8: Get sheet details and streak metrics
    const sheetRes = await fetch(`${BASE_URL}/api/sheets/${sheet.id}`, {
      headers,
    });

    if (sheetRes.status !== 200) {
      const errText = await sheetRes.text();
      throw new Error(`Get sheet failed (${sheetRes.status}): ${errText}`);
    }

    const sheetJson = await sheetRes.json();
    if (!sheetJson.streak || typeof sheetJson.streak.currentStreak !== "number") {
      throw new Error("Streak stats missing in sheet response");
    }
    console.log(`[PASS] Assertion 8: Sheet retrieved with pure streak metrics (currentStreak: ${sheetJson.streak.currentStreak}, totalDays: ${sheetJson.streak.totalCompleteDays})`);

    // Assertion 9: Delete sheet
    const delRes = await fetch(`${BASE_URL}/api/sheets/${sheet.id}`, {
      method: "DELETE",
      headers,
    });

    if (delRes.status !== 200) {
      const errText = await delRes.text();
      throw new Error(`Delete sheet failed (${delRes.status}): ${errText}`);
    }
    console.log(`[PASS] Assertion 9: Sheet deleted successfully with cascading cleanup`);

    console.log("\n==========================================");
    console.log("ALL 9 PHASE 6 LIVE FLOW ASSERTIONS PASSED!");
    console.log("==========================================\n");
  } finally {
    // Cleanup test user
    console.log(`Cleaning up test user: ${userId}`);
    await admin.auth.admin.deleteUser(userId);
    console.log("Cleanup complete.");
  }
}

main().catch((err) => {
  console.error("FATAL verification error:", err);
  process.exit(1);
});
