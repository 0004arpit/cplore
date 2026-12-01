import { NextRequest, NextResponse } from "next/server";
import { verifyBearer } from "@/lib/security";
import { getAdminClient } from "@/lib/supabase/admin";
import { syncCatalog } from "@/lib/providers/codeforces/catalog";
import { isCodeforcesEnabled } from "@/lib/flags";
import {
  assessDatabaseSize,
  formatDatabaseSizeLog,
  DatabaseSizeAssessment,
} from "@/lib/ops/db-size";

export const maxDuration = 60;

/**
 * Nightly, non-fatal storage check. Logs the size every run and a WARNING from 80% of
 * the 500 MB free tier; any failure is logged and ignored so the sync still runs.
 */
async function checkDatabaseSize(
  admin: ReturnType<typeof getAdminClient>
): Promise<DatabaseSizeAssessment | null> {
  try {
    const { data, error } = await admin.rpc("db_size_bytes");
    if (error) {
      console.error("[DB_SIZE] check failed:", error.message);
      return null;
    }
    const assessment = assessDatabaseSize(Number(data));
    if (!assessment) {
      console.error("[DB_SIZE] check returned an unusable value");
      return null;
    }
    const line = formatDatabaseSizeLog(assessment);
    if (assessment.level === "warn") {
      console.warn(line);
    } else {
      console.log(line);
    }
    return assessment;
  } catch (err) {
    console.error("[DB_SIZE] check failed:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function POST(request: NextRequest) {
  // 1. Verify bearer secret
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || !verifyBearer(authHeader, cronSecret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const admin = getAdminClient();

    // Runs first and never blocks the sync. The result is also returned in the body,
    // so pg_net's net._http_response keeps a daily record the owner can query.
    const dbSize = await checkDatabaseSize(admin);

    // Kill-switch: no catalogue sync while Codeforces is turned off.
    if (!isCodeforcesEnabled()) {
      return NextResponse.json(
        { status: "skipped", codeforces: "disabled", dbSize },
        { status: 503 }
      );
    }

    // 2. Full problem catalogue sync
    const result = await syncCatalog(admin);

    return NextResponse.json({
      status: "ok",
      contestsSynced: result.contestsSynced,
      problemsSynced: result.problemsSynced,
      dbSize,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error("Nightly sync error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "internal_error", message: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}

