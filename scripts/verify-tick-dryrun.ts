import { getAdminClient } from "../lib/supabase/admin";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log("=== Testing /api/cron/tick Dry Run against DEV ===");
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    throw new Error("CRON_SECRET not set in environment");
  }

  const admin = getAdminClient();

  // Baseline count
  const { count: initialContestCount } = await admin
    .from("contests")
    .select("id", { count: "exact", head: true });
  console.log(`Initial contests count in DEV: ${initialContestCount}`);

  // Test 1: First tick invocation
  console.log("Invoking POST /api/cron/tick (Run 1)...");
  const t0 = Date.now();
  const res1 = await fetch("http://127.0.0.1:3003/api/cron/tick", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cronSecret}`,
    },
  });
  const elapsed1 = Date.now() - t0;
  const json1 = await res1.json();
  console.log(`Run 1 response (${elapsed1}ms, status ${res1.status}):`, json1);

  if (res1.status !== 200 || json1.status !== "ok") {
    throw new Error(`Run 1 failed with status ${res1.status}: ${JSON.stringify(json1)}`);
  }

  const { count: countAfterRun1 } = await admin
    .from("contests")
    .select("id", { count: "exact", head: true });
  console.log(`Contests count after Run 1: ${countAfterRun1}`);

  // Wait 2.5s to respect Codeforces throttle gap
  console.log("Waiting 2.5s before second tick invocation...");
  await sleep(2500);

  // Test 2: Second tick invocation (Idempotency test)
  console.log("Invoking POST /api/cron/tick (Run 2 - Idempotency)...");
  const t1 = Date.now();
  const res2 = await fetch("http://127.0.0.1:3003/api/cron/tick", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cronSecret}`,
    },
  });
  const elapsed2 = Date.now() - t1;
  const json2 = await res2.json();
  console.log(`Run 2 response (${elapsed2}ms, status ${res2.status}):`, json2);

  if (res2.status !== 200 || json2.status !== "ok") {
    throw new Error(`Run 2 failed with status ${res2.status}: ${JSON.stringify(json2)}`);
  }

  const { count: countAfterRun2 } = await admin
    .from("contests")
    .select("id", { count: "exact", head: true });
  console.log(`Contests count after Run 2: ${countAfterRun2}`);

  if (countAfterRun1 !== countAfterRun2) {
    throw new Error(`Idempotency violated! Count changed from ${countAfterRun1} to ${countAfterRun2}`);
  }
  console.log("[PASS] Contest count identical between runs (Idempotency verified)");

  // Test 3: Unauthorized call should return 401
  const unauthRes = await fetch("http://127.0.0.1:3003/api/cron/tick", {
    method: "POST",
    headers: {
      Authorization: "Bearer invalid-token",
    },
  });
  if (unauthRes.status !== 401) {
    throw new Error(`Expected 401 for invalid token, got ${unauthRes.status}`);
  }
  console.log("[PASS] Unauthorized call rejected with 401");

  console.log("=== /api/cron/tick Dry Run: ALL PASSED ===");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
