import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { parseHandle } from "@/lib/providers/codeforces/handle";
import { generateChallengeCode } from "@/lib/auth/handle-verify";
import { checkIdentifierRateLimit, getClientIp } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { isCodeforcesEnabled } from "@/lib/flags";
import { CODEFORCES_DISABLED_MESSAGE } from "@/lib/providers/codeforces/client";

export async function POST(request: Request) {
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  // A code that cannot be verified is useless while Codeforces is off.
  if (!isCodeforcesEnabled()) {
    return NextResponse.json({ error: CODEFORCES_DISABLED_MESSAGE }, { status: 503 });
  }

  try {
    // Per-IP limit alongside the per-user one (same 10 per minute).
    const ipRl = await checkIdentifierRateLimit(
      `ip:${getClientIp(request.headers)}:handle:challenge`,
      10,
      60
    );
    if (!ipRl.success) {
      return rateLimitResponse(ipRl.reset);
    }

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
    const { data: existing, error: existingErr } = await admin
      .from("handle_challenges")
      .select("blocked_until")
      .eq("user_id", user.id)
      .eq("platform", platform)
      .maybeSingle();
    if (existingErr) {
      // Fail closed: the block check must not be skipped on a read error.
      console.error("handle_challenges read failed:", existingErr.message);
      return internalErrorResponse();
    }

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

    // One UPSERT on (user_id, platform). Only these columns are written, so on
    // conflict attempts / blocked_until are never reset; on insert they take their defaults
    // (0 / null). Replaces the read-then-insert that raced and ignored write errors.
    const { error: upsertErr } = await admin.from("handle_challenges").upsert(
      {
        user_id: user.id,
        platform,
        handle: cleanHandle,
        code,
        expires_at,
        created_at: new Date(now).toISOString(),
      },
      { onConflict: "user_id,platform" }
    );
    if (upsertErr) {
      console.error("handle_challenges upsert failed:", upsertErr.message);
      return internalErrorResponse();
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
