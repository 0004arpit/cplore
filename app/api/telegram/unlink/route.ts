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
    const rl = await checkIdentifierRateLimit(`user:${user.id}:telegram:unlink`, 10, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const admin = getAdminClient();

    // Delete telegram_links for user, then disable alerts (errors checked).
    const { error: linkErr } = await admin.from("telegram_links").delete().eq("user_id", user.id);
    if (linkErr) {
      console.error("telegram_links delete failed:", linkErr.message);
      return internalErrorResponse();
    }

    const { error: profileErr } = await admin
      .from("profiles")
      .update({ alerts_enabled: false })
      .eq("id", user.id);
    if (profileErr) {
      console.error("profiles alerts_enabled update failed:", profileErr.message);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Telegram unlink error:", err);
    return internalErrorResponse();
  }
}
