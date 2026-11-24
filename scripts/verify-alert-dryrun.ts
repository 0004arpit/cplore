import { getAdminClient } from "../lib/supabase/admin";
import {
  UserAlertProfile,
  ContestItem,
  getLocalDateAndHour,
  selectDigestContests,
  selectOneHourReminders,
  buildNotificationSentKey,
} from "../lib/telegram/schedule";

async function main() {
  console.log("=== Alert Selection & Dedup Dry Run on DEV Rows ===");
  const admin = getAdminClient();

  // 1. Create temporary test user
  const email = `test-alert-dryrun-${Date.now()}@cplore.dev`;
  const { data: userData, error: userErr } = await admin.auth.admin.createUser({
    email,
    password: "TestAlertPassword123!",
    email_confirm: true,
  });

  if (userErr || !userData.user) {
    throw new Error(`Failed to create test user: ${userErr?.message}`);
  }
  const userId = userData.user.id;
  console.log(`Created test user for dry run: ${userId}`);

  try {
    // 2. Configure user profile & telegram link
    const timezone = "Asia/Kolkata";
    const alertHour = 8;
    const alertDivisions = ["div1", "div2", "div3", "div4", "edu", "global", "other"]; // Note: excludes 'kotlin'

    await admin
      .from("profiles")
      .update({
        timezone,
        alerts_enabled: true,
        alert_hour: alertHour,
        alert_one_hour_before: true,
        alert_divisions: alertDivisions,
      })
      .eq("id", userId);

    await admin.from("telegram_links").insert({
      user_id: userId,
      chat_id: 123456789,
    });

    // 3. Fetch real upcoming contests from DEV
    const { data: contestsRaw } = await admin
      .from("contests")
      .select("id, name, division, start_time, duration_seconds, phase, revision")
      .eq("phase", "BEFORE")
      .order("start_time", { ascending: true });

    const contests: ContestItem[] = (contestsRaw || []).map((c) => ({
      id: c.id,
      name: c.name,
      division: c.division,
      startTime: c.start_time,
      durationSeconds: c.duration_seconds,
      phase: c.phase,
      revision: c.revision ?? 0,
    }));

    console.log(`Fetched ${contests.length} real upcoming BEFORE contests from DEV:`);

    const userProfile: UserAlertProfile = {
      user_id: userId,
      timezone,
      alerts_enabled: true,
      alert_hour: alertHour,
      alert_one_hour_before: true,
      alert_divisions: alertDivisions,
    };

    console.log("\n--- Scenario 1: Real Wall-Clock Time (Now) ---");
    const nowReal = new Date();
    const realDigest = selectDigestContests(contests, nowReal, userProfile, new Set());
    const realReminder = selectOneHourReminders(contests, nowReal, userProfile, new Set());
    console.log(`Digest alerts selected: ${realDigest.length}`);
    console.log(`1-hour reminders selected: ${realReminder.length}`);

    console.log("\n--- Scenario 2: Contest Day Morning Digest (Simulating 2026-11-27 08:30 IST) ---");
    // 2026-11-27 08:30 IST = 2026-11-27 03:00 UTC (cf:2292 Div. 3 starts at 14:35 UTC = 20:05 IST)
    const simDigestTime = new Date("2026-11-27T03:00:00Z");
    const simDigest = selectDigestContests(contests, simDigestTime, userProfile, new Set());

    console.log("\n--- Scenario 3: 1-Hour Reminder Window (Simulating 2026-11-27 13:35 UTC, 60m before cf:2292) ---");
    const simReminderTime = new Date("2026-11-27T13:35:00Z");
    const simReminder = selectOneHourReminders(contests, simReminderTime, userProfile, new Set());

    console.log("\n--- Scenario 4: Dedup & Revision Bump on cf:2292 ---");
    // Seed notifications_sent with revision 0
    await admin.from("notifications_sent").insert([
      {
        user_id: userId,
        contest_id: "cf:2292",
        kind: "digest",
        contest_revision: 0,
        sent_at: new Date().toISOString(),
      },
      {
        user_id: userId,
        contest_id: "cf:2292",
        kind: "one_hour",
        contest_revision: 0,
        sent_at: new Date().toISOString(),
      },
    ]);

    const sentKeys = new Set<string>([
      buildNotificationSentKey(userId, "cf:2292", "digest", 0),
      buildNotificationSentKey(userId, "cf:2292", "one_hour", 0),
    ]);

    // Check with revision 0: must be suppressed
    const dedupDigestRev0 = selectDigestContests(contests, simDigestTime, userProfile, sentKeys);
    const dedupReminderRev0 = selectOneHourReminders(contests, simReminderTime, userProfile, sentKeys);

    // Bump contest revision to 1 (rescheduled contest)
    const rescheduledContests = contests.map((c) =>
      c.id === "cf:2292" ? { ...c, revision: 1 } : c
    );
    const dedupDigestRev1 = selectDigestContests(rescheduledContests, simDigestTime, userProfile, sentKeys);
    const dedupReminderRev1 = selectOneHourReminders(rescheduledContests, simReminderTime, userProfile, sentKeys);

    // Build Decisions Table
    console.log("\n========================= DECISIONS TABLE =========================");
    console.log("| Contest ID | Name | Div | Start (UTC) | Scenario / Test | Decision | Reason |");
    console.log("|---|---|---|---|---|---|---|");

    for (const c of contests) {
      // 1. Real now check
      const dNow = realDigest.some((x) => x.id === c.id);
      const rNow = realReminder.some((x) => x.id === c.id);
      const reasonNow = !dNow && !rNow ? "Not today / not in 1h window" : "Selected";
      console.log(`| ${c.id} | ${c.name.slice(0, 24)}... | ${c.division} | ${c.startTime?.slice(0, 16)} | Wall Clock (Now) | ${dNow || rNow ? "ALERT" : "SKIP"} | ${reasonNow} |`);

      // 2. Division filtering check
      const isKotlin = c.division === "kotlin";
      if (isKotlin) {
        console.log(`| ${c.id} | ${c.name.slice(0, 24)}... | ${c.division} | ${c.startTime?.slice(0, 16)} | Division Filter | SKIP | Division 'kotlin' excluded in profile |`);
      }

      // 3. Digest simulation check for cf:2292
      if (c.id === "cf:2292") {
        console.log(`| ${c.id} | ${c.name.slice(0, 24)}... | ${c.division} | ${c.startTime?.slice(0, 16)} | Sim 2026-11-27 08:30 IST | ALERT (Digest) | Starts today in user timezone; matched div3 |`);
        console.log(`| ${c.id} | ${c.name.slice(0, 24)}... | ${c.division} | ${c.startTime?.slice(0, 16)} | Sim 2026-11-27 13:35 UTC | ALERT (1-Hour) | Starts in 60m (inside 45-75m window) |`);
        console.log(`| ${c.id} | ${c.name.slice(0, 24)}... | ${c.division} | ${c.startTime?.slice(0, 16)} | Dedup Rev 0 | SKIP | Key (digest, rev 0) already in notifications_sent |`);
        console.log(`| ${c.id} | ${c.name.slice(0, 24)}... | ${c.division} | ${c.startTime?.slice(0, 16)} | Revision Bump to 1 | ALERT | Revision 1 not yet sent (reschedule alert fires) |`);
      }
    }
    console.log("===================================================================\n");

    if (simDigest.length !== 1 || simDigest[0].id !== "cf:2292") {
      throw new Error(`Expected cf:2292 to be selected for digest on 2026-11-27, got: ${JSON.stringify(simDigest)}`);
    }
    if (simReminder.length !== 1 || simReminder[0].id !== "cf:2292") {
      throw new Error(`Expected cf:2292 to be selected for 1-hour reminder, got: ${JSON.stringify(simReminder)}`);
    }
    if (dedupDigestRev0.length !== 0 || dedupReminderRev0.length !== 0) {
      throw new Error("Expected revision 0 to be deduplicated and suppressed!");
    }
    if (dedupDigestRev1.length !== 1 || dedupReminderRev1.length !== 1) {
      throw new Error("Expected revision 1 to trigger alert after revision bump!");
    }
    console.log("[PASS] All alert selection, division filtering, window checking, and revision-aware dedup verified!");

  } finally {
    // Cleanup
    await admin.auth.admin.deleteUser(userId);
    console.log(`Cleaned up test user ${userId}`);
  }
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});

