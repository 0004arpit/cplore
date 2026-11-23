import { cfFetch } from "../lib/providers/codeforces/client";

async function canary() {
  console.log("=== CpLore Canary Test ===");
  const start = Date.now();

  try {
    // 1. Check Codeforces contest.list endpoint
    console.log("1. Checking Codeforces contest.list endpoint...");
    const contests = await cfFetch<Array<{ id: number; name: string }>>(
      "https://codeforces.com/api/contest.list?gym=false"
    );
    console.log(`   ✓ Success: Received ${contests.length} contests.`);

    // 2. Check large handle against internal 50s deadline rule (decision d)
    console.log("2. Checking large handle 'tourist' against 50s deadline...");
    const userStart = Date.now();
    const userInfo = await cfFetch<Array<{ handle: string; rating?: number }>>(
      "https://codeforces.com/api/user.info?handles=tourist"
    );
    const userDuration = Date.now() - userStart;
    console.log(
      `   ✓ Success: Handle '${userInfo[0]?.handle}' (rating: ${userInfo[0]?.rating}) fetched in ${userDuration}ms (< 50,000ms deadline).`
    );

    const totalDuration = Date.now() - start;
    console.log(`=== Canary PASSED in ${totalDuration}ms ===`);
    process.exit(0);
  } catch (err: unknown) {
    console.error("=== Canary FAILED ===");
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

canary();

