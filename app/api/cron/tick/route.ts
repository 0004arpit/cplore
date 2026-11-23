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
import {
  ContestItem,
  UserAlertProfile,
  selectDigestContests,
  selectOneHourReminders,
  formatDigestMessage,
  formatReminderMessage,
  buildNotificationSentKey,
} from "@/lib/telegram/schedule";
import { sendTelegramMessage } from "@/lib/telegram/client";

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

    // 4. Alert step (Phase 5, only when TELEGRAM_BOT_TOKEN exists)-13.2
    if (process.env.TELEGRAM_BOT_TOKEN) {
      const [contestsRes, profilesRes, linksRes, sentRes] = await Promise.all([
        admin
          .from("contests")
          .select("id, name, division, start_time, duration_seconds, phase, revision")
          .eq("phase", "BEFORE"),
        admin
          .from("profiles")
          .select("id, timezone, alert_hour, alert_one_hour_before, alert_divisions, alerts_enabled")
          .eq("alerts_enabled", true),
        admin.from("telegram_links").select("user_id, chat_id"),
        admin
          .from("notifications_sent")
          .select("user_id, contest_id, kind, contest_revision")
          .gte(
            "sent_at",
            new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
          ),
      ]);

      const upcomingContests: ContestItem[] = (contestsRes.data || []).map(
        (c) => ({
          id: c.id,
          name: c.name,
          division: c.division,
          startTime: c.start_time,
          durationSeconds: c.duration_seconds,
          phase: c.phase,
          revision: c.revision ?? 0,
        })
      );

      const chatMap = new Map<string, number>();
      for (const link of linksRes.data || []) {
        if (link.chat_id != null) {
          chatMap.set(link.user_id, Number(link.chat_id));
        }
      }

      const sentKeys = new Set<string>();
      for (const sent of sentRes.data || []) {
        sentKeys.add(
          buildNotificationSentKey(
            sent.user_id,
            sent.contest_id,
            sent.kind as "digest" | "one_hour",
            sent.contest_revision ?? 0
          )
        );
      }

      const now = new Date();
      for (const p of profilesRes.data || []) {
        const chatId = chatMap.get(p.id);
        if (!chatId) continue;

        const profile: UserAlertProfile = {
          user_id: p.id,
          timezone: p.timezone || "UTC",
          alerts_enabled: p.alerts_enabled,
          alert_hour: p.alert_hour ?? 8,
          alert_one_hour_before: p.alert_one_hour_before ?? true,
          alert_divisions: p.alert_divisions || [],
        };

        // 4a. Morning Digest
        const digestContests = selectDigestContests(
          upcomingContests,
          now,
          profile,
          sentKeys
        );
        if (digestContests.length > 0) {
          const msg = formatDigestMessage(digestContests, profile.timezone);
          const sendRes = await sendTelegramMessage(chatId, msg);
          if (sendRes.blocked) {
            await admin
              .from("profiles")
              .update({ alerts_enabled: false })
              .eq("id", p.id);
            continue;
          } else if (sendRes.ok) {
            for (const c of digestContests) {
              const key = buildNotificationSentKey(
                p.id,
                c.id,
                "digest",
                c.revision ?? 0
              );
              sentKeys.add(key);
              await admin.from("notifications_sent").upsert(
                {
                  user_id: p.id,
                  contest_id: c.id,
                  kind: "digest",
                  contest_revision: c.revision ?? 0,
                  sent_at: new Date().toISOString(),
                },
                { onConflict: "user_id,contest_id,kind,contest_revision" }
              );
            }
          }
          await new Promise((r) => setTimeout(r, 50));
        }

        // 4b. 1-Hour Reminder
        const reminderContests = selectOneHourReminders(
          upcomingContests,
          now,
          profile,
          sentKeys
        );
        for (const c of reminderContests) {
          const msg = formatReminderMessage(c, profile.timezone);
          const sendRes = await sendTelegramMessage(chatId, msg);
          if (sendRes.blocked) {
            await admin
              .from("profiles")
              .update({ alerts_enabled: false })
              .eq("id", p.id);
            break;
          } else if (sendRes.ok) {
            const key = buildNotificationSentKey(
              p.id,
              c.id,
              "one_hour",
              c.revision ?? 0
            );
            sentKeys.add(key);
            await admin.from("notifications_sent").upsert(
              {
                user_id: p.id,
                contest_id: c.id,
                kind: "one_hour",
                contest_revision: c.revision ?? 0,
                sent_at: new Date().toISOString(),
              },
              { onConflict: "user_id,contest_id,kind,contest_revision" }
            );
          }
          await new Promise((r) => setTimeout(r, 50));
        }
      }
    }

    // 5. Housekeeping: delete expired handle_challenges, telegram_link_tokens, and notifications_sent older than 60 days
    const nowIso = new Date().toISOString();
    const sixtyDaysAgo = new Date(
      Date.now() - 60 * 24 * 60 * 60 * 1000
    ).toISOString();
    await Promise.allSettled([
      admin.from("handle_challenges").delete().lt("expires_at", nowIso),
      admin.from("telegram_link_tokens").delete().lt("expires_at", nowIso),
      admin.from("notifications_sent").delete().lt("sent_at", sixtyDaysAgo),
    ]);

    return NextResponse.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch (err: unknown) {
    console.error("Cron tick error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "internal_error", message: err instanceof Error ? err.message : "Error running tick" },
      { status: 500 }
    );
  }
}

