import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin, isRecentSignIn } from "@/lib/auth/helpers";
import { validateDeletionConfirmation } from "@/lib/account/deletion";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function POST(request: Request) {
  // Safeguard c: Strict CSRF validation
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  try {
    const supabase = await createClient();
    // Rule: Server-verified session ONLY, never trusts user ID from body
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Safeguard d: Rate limit 3 attempts per hour per user
    const rl = await checkIdentifierRateLimit(`user:${user.id}:account:delete`, 3, 3600);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    // Safeguard b: Recent sign-in within last 10 minutes
    const now = Date.now();
    if (!isRecentSignIn(user.last_sign_in_at, now)) {
      return NextResponse.json(
        {
          error:
            "Security check: Your login session is older than 10 minutes. Please sign out, sign in with Google again, and retry account deletion.",
        },
        { status: 400 }
      );
    }

    // Find linked handle to check confirmation requirement
    const { data: handleRow } = await supabase
      .from("linked_handles")
      .select("handle")
      .eq("user_id", user.id)
      .eq("platform", "codeforces")
      .maybeSingle();

    const body = await request.json().catch(() => null);
    const confirmed = validateDeletionConfirmation(
      body?.confirm,
      handleRow?.handle
    );

    if (!confirmed) {
      const expected = handleRow?.handle || "DELETE";
      return NextResponse.json(
        {
          error: `Confirmation mismatch. Please type "${expected}" to confirm deletion.`,
        },
        { status: 400 }
      );
    }

    // Safeguard e: Log event (user id, time) without tokens
    console.log(
      "[Account Deletion]",
      JSON.stringify({
        userId: user.id,
        timestamp: new Date().toISOString(),
        hadLinkedHandle: Boolean(handleRow?.handle),
      })
    );

    // Call service-role admin.auth.admin.deleteUser(user.id)
    // Deleting auth.users cascades to profiles and all dependent user rows
    const admin = getAdminClient();
    const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      console.error("Admin deleteUser error:", deleteErr);
      return internalErrorResponse();
    }

    // Sign out session and clear cookies
    await supabase.auth.signOut();

    return NextResponse.json({
      success: true,
      redirect: "/goodbye",
    });
  } catch (err) {
    console.error("Account deletion handler error:", err);
    return internalErrorResponse();
  }
}
