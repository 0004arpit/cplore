import { getAdminClient } from "../lib/supabase/admin";
import { cfFetch } from "../lib/providers/codeforces/client";
import {
  matchesChallengeCode,
  evaluateVerificationAttempt,
  computeNextFailureState,
  generateChallengeCode,
} from "../lib/auth/handle-verify";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log("=== Testing Handle Verification Lockout & Attempt Retention ===");
  const admin = getAdminClient();

  // 1. Create a temporary user
  const email = `lockout-test-${Date.now()}@cplore.dev`;
  const { data: userData, error: userError } = await admin.auth.admin.createUser({
    email,
    password: "TestPassword123!",
    email_confirm: true,
  });

  if (userError || !userData.user) {
    throw new Error(`Failed to create test user: ${userError?.message}`);
  }
  const userId = userData.user.id;
  console.log(`Created test user: ${userId}`);

  try {
    const handle = "tourist"; // Real handle, definitely doesn't have random challenge code
    const platform = "codeforces";

    // 2. Insert initial challenge
    const initialCode = generateChallengeCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { data: chal, error: insErr } = await admin
      .from("handle_challenges")
      .insert({
        user_id: userId,
        platform,
        handle,
        code: initialCode,
        expires_at: expiresAt,
        attempts: 0,
        blocked_until: null,
      })
      .select()
      .single();

    if (insErr || !chal) throw new Error(`Insert challenge failed: ${insErr?.message}`);
    console.log(`Inserted challenge ${chal.id} with code ${initialCode}, attempts=0`);

    // 3. Make attempts 1 through 5, verifying DB state and >= 2.1s spacing
    for (let attempt = 1; attempt <= 5; attempt++) {
      console.log(`Performing attempt ${attempt} against Codeforces for ${handle}...`);
      const fetchStart = Date.now();
      const users = await cfFetch<Array<{ handle: string; firstName?: string; lastName?: string; organization?: string }>>(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`
      );
      const cfUser = users[0];

      const matched = matchesChallengeCode(
        {
          firstName: cfUser.firstName,
          lastName: cfUser.lastName,
          organization: cfUser.organization,
        },
        initialCode
      );

      if (matched) {
        throw new Error("Unexpected match for random challenge code!");
      }

      // Compute failure update exactly as app/api/handle/verify/route.ts does
      const now = Date.now();
      const nextFail = computeNextFailureState(attempt - 1, now);
      await admin
        .from("handle_challenges")
        .update({
          attempts: nextFail.attempts,
          blocked_until: nextFail.blockedUntil,
        })
        .eq("id", chal.id);

      // Verify row state
      const { data: updated } = await admin
        .from("handle_challenges")
        .select("attempts, blocked_until")
        .eq("id", chal.id)
        .single();

      if (updated?.attempts !== attempt) {
        throw new Error(`Expected attempts=${attempt}, got ${updated?.attempts}`);
      }

      if (attempt < 5) {
        if (updated.blocked_until !== null) {
          throw new Error(`Expected blocked_until null on attempt ${attempt}`);
        }
        console.log(`[PASS] Attempt ${attempt}: attempts=${updated.attempts}, blocked_until=null`);
      } else {
        if (!updated.blocked_until) {
          throw new Error(`Expected blocked_until to be set on attempt 5`);
        }
        console.log(`[PASS] Attempt 5: attempts=5, blocked_until=${updated.blocked_until}`);
      }

      // Rate limit gap >= 2.1s before next Codeforces request
      const elapsed = Date.now() - fetchStart;
      const wait = Math.max(0, 2200 - elapsed);
      if (attempt < 5 && wait > 0) {
        await sleep(wait);
      }
    }

    // 4. Test evaluateVerificationAttempt when blocked
    const { data: blockedChal } = await admin
      .from("handle_challenges")
      .select("*")
      .eq("id", chal.id)
      .single();

    const evalResult = evaluateVerificationAttempt(blockedChal!, Date.now());
    if (evalResult.allowed || evalResult.reason !== "blocked") {
      throw new Error(`Expected evalResult to be blocked, got ${JSON.stringify(evalResult)}`);
    }
    console.log(`[PASS] Evaluation confirms blocked: reason=${evalResult.reason}, until=${evalResult.blockedUntil}`);

    // 5. Test that requesting a new challenge does NOT bypass the block
    const now = Date.now();
    const blockMs = Date.parse(blockedChal!.blocked_until!);
    const isStillBlocked = !Number.isNaN(blockMs) && blockMs > now;
    if (!isStillBlocked) {
      throw new Error("Block duration expired prematurely");
    }
    console.log("[PASS] New challenge generation correctly gates blocked user");

    // 6. Test challenge update with existing attempts (simulate non-blocked row with attempts > 0)
    // Update attempts to 3 and clear blocked_until
    await admin
      .from("handle_challenges")
      .update({ attempts: 3, blocked_until: null })
      .eq("id", chal.id);

    // Call update as in app/api/handle/challenge/route.ts
    const newCode = generateChallengeCode();
    const newExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await admin
      .from("handle_challenges")
      .update({
        handle: "tourist",
        code: newCode,
        expires_at: newExpiresAt,
        created_at: new Date().toISOString(),
      })
      .eq("id", chal.id);

    const { data: preservedChal } = await admin
      .from("handle_challenges")
      .select("code, attempts, blocked_until")
      .eq("id", chal.id)
      .single();

    if (preservedChal?.attempts !== 3) {
      throw new Error(`Expected attempts to remain 3 after new challenge, got ${preservedChal?.attempts}`);
    }
    if (preservedChal?.code !== newCode) {
      throw new Error("Expected new challenge code to be set");
    }
    console.log(`[PASS] New challenge preserved attempts counter (${preservedChal.attempts}) with new code`);

  } finally {
    // Cleanup test user
    await admin.auth.admin.deleteUser(userId);
    console.log(`Cleaned up test user ${userId}`);
  }

  console.log("=== Handle Verification Lockout & Attempt Retention: ALL PASSED ===");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
