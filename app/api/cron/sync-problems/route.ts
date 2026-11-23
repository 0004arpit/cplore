import { NextRequest, NextResponse } from "next/server";
import { verifyBearer } from "@/lib/security";
import { getAdminClient } from "@/lib/supabase/admin";
import { syncCatalog } from "@/lib/providers/codeforces/catalog";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  // 1. Verify bearer secret
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || !verifyBearer(authHeader, cronSecret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const admin = getAdminClient();

    // 2. Full problem catalogue sync
    const result = await syncCatalog(admin);

    return NextResponse.json({
      status: "ok",
      contestsSynced: result.contestsSynced,
      problemsSynced: result.problemsSynced,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error("Nightly sync error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "internal_error", message: err instanceof Error ? err.message : "Error running problem sync" },
      { status: 500 }
    );
  }
}

