import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/auth/helpers";
import {
  cfFetch,
  CodeforcesUnavailableError,
  CodeforcesUserNotFoundError,
} from "@/lib/providers/codeforces/client";
import {
  matchesChallengeCode,
  evaluateVerificationAttempt,
  computeNextFailureState,
} from "@/lib/auth/handle-verify";

interface CodeforcesUserInfo {
  handle: string;
  firstName?: string;
  lastName?: string;
  organization?: string;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const requestUrl = new URL(request.url);

  if (origin && !isSameOrigin(origin, requestUrl.origin)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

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
      const res = await cfFetch<{ status: "OK"; result: CodeforcesUserInfo[] }>(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(challenge.handle)}`
      );
      if (!res.result || res.result.length === 0) {
        return NextResponse.json(
          { error: "Codeforces user not found." },
          { status: 404 }
        );
      }
      cfUser = res.result[0];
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
        return NextResponse.json(
          { error: "Failed to claim handle in database." },
          { status: 500 }
        );
      }

      // Delete challenge row after successful verification
      await admin.from("handle_challenges").delete().eq("id", challenge.id);

      return NextResponse.json({
        success: true,
        handle: challenge.handle,
        display_handle: cfUser.handle,
      });
    }

    // Verification failed: increment attempts and block after 5 failures
    const nextFail = computeNextFailureState(challenge.attempts, now);
    await admin
      .from("handle_challenges")
      .update({
        attempts: nextFail.attempts,
        blocked_until: nextFail.blockedUntil,
      })
      .eq("id", challenge.id);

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
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
