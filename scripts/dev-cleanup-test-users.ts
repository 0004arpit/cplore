import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing Supabase credentials in environment.");
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) {
    throw new Error(`listUsers failed: ${error.message}`);
  }

  const allUsers = data.users;
  console.log(`Total users in DEV auth.users: ${allUsers.length}`);

  // Strict email filter matching test user patterns
  const testUserPattern = /^(test_rls_[ab]_\d+|test_sheets_[ab]_\d+|test_sheets_flow_\d+|test_social_[abc]_\d+|test-alert-dryrun-\d+|lockout-test-\d+)@(example\.com|cplore\.dev)$/;
  const matchingUsers = allUsers.filter((u) => u.email && testUserPattern.test(u.email));

  console.log(`Matching leftover test users found: ${matchingUsers.length}`);
  for (const u of matchingUsers) {
    console.log(`  - ID: ${u.id}, Email: ${u.email}, Created: ${u.created_at}`);
  }

  if (matchingUsers.length === 0) {
    console.log("No leftover test users to clean up.");
    return;
  }

  console.log("Cleaning up leftover test users...");
  for (const u of matchingUsers) {
    const { error: delErr } = await admin.auth.admin.deleteUser(u.id);
    if (delErr) {
      console.error(`Failed to delete user ${u.id}:`, delErr.message);
    } else {
      console.log(`  [DELETED] ${u.id} (${u.email})`);
    }
  }

  // Re-verify count
  const { data: afterData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  console.log(`Remaining users in DEV after cleanup: ${afterData?.users.length ?? 0}`);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
