import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { parseHandle } from "@/lib/providers/codeforces/handle";
import { generateChallengeCode } from "@/lib/auth/handle-verify";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:challenge`, 10, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body.handle !== "string") {
      return NextResponse.json(
        { error: "Handle is required" },
        { status: 400 }
      );
    }

    const parsed = parseHandle(body.handle);
    if (!parsed.valid) {
      return NextResponse.json(
        { error: parsed.error || "Invalid Codeforces handle format" },
        { status: 400 }
      );
    }

    const platform = "codeforces";
    const cleanHandle = parsed.normalized;
    const admin = getAdminClient();

    // Check existing challenge to avoid overriding active block
    const { data: existing } = await admin
      .from("handle_challenges")
      .select("id, attempts, blocked_until")
      .eq("user_id", user.id)
      .eq("platform", platform)
      .maybeSingle();

    const now = Date.now();
    if (existing?.blocked_until) {
      const blockMs = Date.parse(existing.blocked_until);
      if (!Number.isNaN(blockMs) && blockMs > now) {
        return NextResponse.json(
          {
            error: "Too many failed attempts. You are temporarily blocked.",
            blocked_until: existing.blocked_until,
          },
          { status: 429 }
        );
      }
    }

    const code = generateChallengeCode();
    const expires_at = new Date(now + 10 * 60 * 1000).toISOString(); // 10 minutes

    if (existing) {
      // Replaces code and expires_at but NEVER resets attempts or blocked_until
      await admin
        .from("handle_challenges")
        .update({
          handle: cleanHandle,
          code,
          expires_at,
          created_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await admin.from("handle_challenges").insert({
        user_id: user.id,
        platform,
        handle: cleanHandle,
        code,
        expires_at,
        attempts: 0,
        blocked_until: null,
      });
    }

    return NextResponse.json({
      success: true,
      handle: cleanHandle,
      code,
      expires_at,
    });
  } catch (err) {
    console.error("Challenge generation error:", err);
    return internalErrorResponse();
  }
}
