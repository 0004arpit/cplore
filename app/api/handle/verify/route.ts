import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import {
  cfFetch,
  CodeforcesUnavailableError,
  CodeforcesUserNotFoundError,
  CODEFORCES_DISABLED_MESSAGE,
} from "@/lib/providers/codeforces/client";
import {
  matchesChallengeCode,
  evaluateVerificationAttempt,
  computeNextFailureState,
} from "@/lib/auth/handle-verify";
import { checkIdentifierRateLimit, getClientIp } from "@/lib/ratelimit";
import { refreshUserSolves } from "@/lib/sheets/service";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { isCodeforcesEnabled } from "@/lib/flags";

interface CodeforcesUserInfo {
  handle: string;
  firstName?: string;
  lastName?: string;
  organization?: string;
}

export async function POST(request: Request) {
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  // Kill-switch (cfFetch would refuse too; answer before touching the DB).
  if (!isCodeforcesEnabled()) {
    return NextResponse.json({ error: CODEFORCES_DISABLED_MESSAGE }, { status: 503 });
  }

  try {
    // Per-IP limit (10 per hour) in addition to the per-user one,
    // so many accounts behind one IP cannot multiply user.info calls.
    const ipRl = await checkIdentifierRateLimit(
      `ip:${getClientIp(request.headers)}:handle:verify`,
      10,
      3600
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:verify`, 10, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const platform = "codeforces";
    const admin = getAdminClient();

    const { data: challenge } = await admin
      .from("handle_challenges")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", platform)
      .maybeSingle();

    if (!challenge) {
      return NextResponse.json(
        { error: "No pending verification challenge found." },
        { status: 404 }
      );
    }

    const now = Date.now();
    const evalResult = evaluateVerificationAttempt(challenge, now);
    if (!evalResult.allowed) {
      if (evalResult.reason === "blocked") {
        return NextResponse.json(
          {
            error: "Too many failed attempts. You are temporarily blocked.",
            blocked_until: evalResult.blockedUntil,
          },
          { status: 429 }
        );
      }
      return NextResponse.json(
        { error: "Verification code has expired. Please generate a new code." },
        { status: 400 }
      );
    }

    // Direct Codeforces fetch (never reads handle_cache)
    let cfUser: CodeforcesUserInfo;
    try {
      const users = await cfFetch<CodeforcesUserInfo[]>(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(challenge.handle)}`
      );
      if (!users || users.length === 0) {
        return NextResponse.json(
          { error: "Codeforces user not found." },
          { status: 404 }
        );
      }
      cfUser = users[0];
    } catch (cfErr) {
      if (cfErr instanceof CodeforcesUserNotFoundError) {
        return NextResponse.json(
          { error: "Codeforces user not found." },
          { status: 404 }
        );
      }
      if (cfErr instanceof CodeforcesUnavailableError) {
        return NextResponse.json(
          { error: "Codeforces is currently unavailable. Please try again shortly." },
          { status: 503 }
        );
      }
      throw cfErr;
    }

    const matched = matchesChallengeCode(
      {
        firstName: cfUser.firstName,
        lastName: cfUser.lastName,
        organization: cfUser.organization,
      },
      challenge.code
    );

    if (matched) {
      // Latest verification wins: moves ownership via claim_handle RPC
      const { error: claimErr } = await admin.rpc("claim_handle", {
        p_user: user.id,
        p_platform: platform,
        p_handle: challenge.handle,
        p_display: cfUser.handle,
      });

      if (claimErr) {
        console.error("claim_handle RPC error:", claimErr);
        return internalErrorResponse();
      }

      // Delete challenge row after successful verification (the link already succeeded;
      // a leftover row only expires, so a failure is logged).
      const { error: delErr } = await admin.from("handle_challenges").delete().eq("id", challenge.id);
      if (delErr) {
        console.error("handle_challenges delete after verify failed:", delErr.message);
      }

      // After linking, fetch the full history once and write
      // user_problem_stats. Runs after the response is sent; failures are only logged.
      const verifiedUserId = user.id;
      after(async () => {
        try {
          await refreshUserSolves(admin, verifiedUserId);
        } catch (refreshErr) {
          console.error(
            "Post-link user_problem_stats refresh failed:",
            refreshErr instanceof Error ? refreshErr.message : String(refreshErr)
          );
        }
      });

      return NextResponse.json({
        success: true,
        handle: challenge.handle,
        display_handle: cfUser.handle,
      });
    }

    // Verification failed: increment attempts and block after 5 failures
    const nextFail = computeNextFailureState(challenge.attempts, now);
    const { error: failErr } = await admin
      .from("handle_challenges")
      .update({
        attempts: nextFail.attempts,
        blocked_until: nextFail.blockedUntil,
      })
      .eq("id", challenge.id);
    if (failErr) {
      // The 5-failure block depends on this counter; never answer as if it counted.
      console.error("handle_challenges attempts update failed:", failErr.message);
      return internalErrorResponse();
    }

    return NextResponse.json(
      {
        success: false,
        error:
          "Verification code not found in Codeforces profile (checked first name, last name, and organization).",
        attempts: nextFail.attempts,
        blocked_until: nextFail.blockedUntil,
      },
      { status: 400 }
    );
  } catch (err) {
    console.error("Handle verification route error:", err);
    return internalErrorResponse();
  }
}
