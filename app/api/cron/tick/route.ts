import { NextRequest, NextResponse } from "next/server";
import { verifyBearer } from "@/lib/security";
import { getAdminClient } from "@/lib/supabase/admin";
import { cfFetch } from "@/lib/providers/codeforces/client";
import { parseDivision } from "@/lib/providers/codeforces/division";
import {
  syncCatalog,
  RawCfContest,
  fetchExistingContests,
  isContestChanged,
} from "@/lib/providers/codeforces/catalog";
import { NormalizedContest } from "@/lib/providers/types";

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

    // 2. Fetch contest.list (gym=false) & existing contests concurrently
    const [rawContests, existingContests] = await Promise.all([
      cfFetch<RawCfContest[]>(
        "https://codeforces.com/api/contest.list?gym=false"
      ),
      fetchExistingContests(admin),
    ]);

    const contestsToUpsert: NormalizedContest[] = [];
    for (const c of rawContests) {
      const candidate: NormalizedContest = {
        id: `cf:${c.id}`,
        platform: "codeforces",
        name: c.name,
        type: c.type ?? null,
        division: parseDivision(c.name),
        phase: c.phase as NormalizedContest["phase"],
        start_time: c.startTimeSeconds ? new Date(c.startTimeSeconds * 1000).toISOString() : null,
        duration_seconds: c.durationSeconds ?? null,
        url: `https://codeforces.com/contest/${c.id}`,
        revision: 0,
        updated_at: new Date().toISOString(),
      };

      const existing = existingContests.get(candidate.id);
      if (isContestChanged(candidate, existing)) {
        contestsToUpsert.push(candidate);
      }
    }

    // Upsert changed contests in chunks of 1000
    const CHUNK_SIZE = 1000;
    for (let i = 0; i < contestsToUpsert.length; i += CHUNK_SIZE) {
      const chunk = contestsToUpsert.slice(i, i + CHUNK_SIZE);
      await admin.from("contests").upsert(
        chunk.map((c) => ({
          id: c.id,
          platform: c.platform,
          name: c.name,
          type: c.type,
          division: c.division,
          phase: c.phase,
          start_time: c.start_time,
          duration_seconds: c.duration_seconds,
          url: c.url,
        })),
        { onConflict: "id" }
      );
    }

    // 3. Check if any contest FINISHED within last 14 days has ZERO problems
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const { data: recentFinished } = await admin
      .from("contests")
      .select("id")
      .eq("phase", "FINISHED")
      .gte("start_time", fourteenDaysAgo);

    let needsProblemSync = false;
    if (recentFinished && recentFinished.length > 0) {
      for (const contest of recentFinished) {
        const { count, error } = await admin
          .from("problems")
          .select("id", { count: "exact", head: true })
          .eq("contest_id", contest.id);

        if (!error && count === 0) {
          needsProblemSync = true;
          break;
        }
      }
    }

    // Rate-limit problem sync to at most once per 60 minutes
    if (needsProblemSync) {
      const { data: syncState } = await admin
        .from("sync_state")
        .select("value, updated_at")
        .eq("key", "cf_catalog_last_run")
        .maybeSingle();

      const lastRunTime = syncState?.updated_at ? new Date(syncState.updated_at).getTime() : 0;
      const ONE_HOUR_MS = 60 * 60 * 1000;

      if (Date.now() - lastRunTime >= ONE_HOUR_MS) {
        await syncCatalog(admin);
      }
    }

    // Recompute canonical ids
    await admin.rpc("recompute_canonical_ids");

    return NextResponse.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch (err: unknown) {
    console.error("Cron tick error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "internal_error", message: err instanceof Error ? err.message : "Error running tick" },
      { status: 500 }
    );
  }
}

