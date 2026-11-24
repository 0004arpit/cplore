import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSocialEnabled } from "@/lib/flags";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { getFriendsLeaderboard } from "@/lib/social/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isSocialEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:social:leaderboard:get`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(Math.ceil((rl.reset - Date.now()) / 1000));
    }

    const [weekly, allTime] = await Promise.all([
      getFriendsLeaderboard(user.id, "weekly"),
      getFriendsLeaderboard(user.id, "all_time"),
    ]);

    return NextResponse.json({
      weekly,
      allTime,
    });
  } catch (err) {
    console.error("Leaderboard GET route error:", err);
    return internalErrorResponse();
  }
}
