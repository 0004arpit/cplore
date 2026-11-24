import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { internalErrorResponse } from "@/lib/security";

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

    const platform = "codeforces";
    const admin = getAdminClient();

    // Delete linked handle
    await admin
      .from("linked_handles")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", platform);

    // Delete linked user problem stats
    await admin
      .from("user_problem_stats")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", platform);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Handle unlink error:", err);
    return internalErrorResponse();
  }
}
