import { getAdminClient } from "../lib/supabase/admin";
import { syncCatalog } from "../lib/providers/codeforces/catalog";

async function main() {
  console.log("=== CpLore Codeforces Catalogue Sync ===");

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("BLOCKED: Missing Supabase credentials in .env.local.");
    console.error("Please add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local.");
    process.exit(0);
  }

  try {
    const admin = getAdminClient();
    console.log("Fetching and syncing Codeforces catalogue...");
    const result = await syncCatalog(admin);
    console.log(`Sync completed successfully!`);
    console.log(`Contests synced: ${result.contestsSynced}`);
    console.log(`Problems synced: ${result.problemsSynced}`);
  } catch (err: unknown) {
    console.error("Sync failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();

