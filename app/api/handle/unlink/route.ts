import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";

export async function POST(request: Request) {
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Per-user limit (each call costs Supabase reads/writes).
    const rl = await checkIdentifierRateLimit(`user:${user.id}:handle:unlink`, 10, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const platform = "codeforces";
    const admin = getAdminClient();

    // Delete linked handle, then its problem stats. Errors are checked: never
    // report success for an unlink that did not happen.
    const { error: linkErr } = await admin
      .from("linked_handles")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", platform);
    if (linkErr) {
      console.error("linked_handles delete failed:", linkErr.message);
      return internalErrorResponse();
    }

    const { error: statsErr } = await admin
      .from("user_problem_stats")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", platform);
    if (statsErr) {
      console.error("user_problem_stats delete failed:", statsErr.message);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Handle unlink error:", err);
    return internalErrorResponse();
  }
}
