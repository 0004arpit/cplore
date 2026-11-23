export interface UserAlertProfile {
  user_id: string;
  timezone: string;
  alerts_enabled: boolean;
  alert_hour: number;
  alert_one_hour_before: boolean;
  alert_divisions: string[];
}

export interface ContestItem {
  id: string; // e.g. 'cf:2040'
  name: string;
  division?: string | null;
  startTime: string | null; // ISO-8601 string
  durationSeconds?: number | null;
  phase: string;
  revision?: number;
}

/**
 * Extracts local date (YYYY-MM-DD) and hour (0..23) for a given Date and IANA timezone.
 * Uses Intl.DateTimeFormat with hourCycle: 'h23'.
 */
export function getLocalDateAndHour(
  now: Date,
  timeZone: string
): { localDate: string; localHour: number } {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      hourCycle: "h23",
    });

    const parts = formatter.formatToParts(now);
    let year = "";
    let month = "";
    let day = "";
    let hour = 0;

    for (const part of parts) {
      if (part.type === "year") year = part.value;
      if (part.type === "month") month = part.value;
      if (part.type === "day") day = part.value;
      if (part.type === "hour") {
        const parsedHour = parseInt(part.value, 10);
        hour = Number.isNaN(parsedHour) ? 0 : parsedHour % 24;
      }
    }

    return {
      localDate: `${year}-${month}-${day}`,
      localHour: hour,
    };
  } catch {
    // Fallback to UTC if timezone is invalid
    const iso = now.toISOString();
    return {
      localDate: iso.slice(0, 10),
      localHour: now.getUTCHours(),
    };
  }
}

/**
 * Checks if current local hour falls within the 3-hour digest window:
 * localHour >= alertHour AND < alertHour + 3 (handles 24-hour wrap-around cleanly).
 */
export function isInDigestWindow(localHour: number, alertHour: number): boolean {
  const normLocal = ((localHour % 24) + 24) % 24;
  const normAlert = ((alertHour % 24) + 24) % 24;
  const diff = ((normLocal - normAlert) % 24 + 24) % 24;
  return diff >= 0 && diff < 3;
}

/**
 * Generates unique deduplication key for notifications_sent table.
 */
export function buildNotificationSentKey(
  userId: string,
  contestId: string,
  kind: "digest" | "one_hour",
  contestRevision: number = 0
): string {
  return `${userId}:${contestId}:${kind}:${contestRevision}`;
}

/**
 * Selects upcoming contests starting today in user's timezone matching user alert profile.
 * - phase === 'BEFORE'
 * - start falls on today's local date
 * - start is in the future
 * - division matches user's alert_divisions
 * - not yet sent for that (contest_id, 'digest', revision)
 */
export function selectDigestContests(
  contests: ContestItem[],
  now: Date,
  userProfile: UserAlertProfile,
  sentKeys: Set<string>
): ContestItem[] {
  if (!userProfile.alerts_enabled) {
    return [];
  }

  const { localDate, localHour } = getLocalDateAndHour(
    now,
    userProfile.timezone
  );
  if (!isInDigestWindow(localHour, userProfile.alert_hour)) {
    return [];
  }

  const nowMs = now.getTime();
  const allowedDivisions = new Set(userProfile.alert_divisions);

  return contests
    .filter((c) => {
      if (c.phase !== "BEFORE" || !c.startTime) return false;
      const startMs = Date.parse(c.startTime);
      if (Number.isNaN(startMs) || startMs <= nowMs) return false;

      // Division check
      const div = c.division || "other";
      if (!allowedDivisions.has(div)) return false;

      // Same local day check
      const startLocal = getLocalDateAndHour(
        new Date(startMs),
        userProfile.timezone
      );
      if (startLocal.localDate !== localDate) return false;

      // Revision-aware dedup check
      const key = buildNotificationSentKey(
        userProfile.user_id,
        c.id,
        "digest",
        c.revision ?? 0
      );
      if (sentKeys.has(key)) return false;

      return true;
    })
    .sort((a, b) => Date.parse(a.startTime!) - Date.parse(b.startTime!));
}

/**
 * Selects upcoming contests starting in (now + 45 min, now + 75 min]:
 * - phase === 'BEFORE'
 * - start is within (45 min, 75 min]
 * - division matches user's alert_divisions
 * - not yet sent for that (contest_id, 'one_hour', revision)
 */
export function selectOneHourReminders(
  contests: ContestItem[],
  now: Date,
  userProfile: UserAlertProfile,
  sentKeys: Set<string>
): ContestItem[] {
  if (!userProfile.alerts_enabled || !userProfile.alert_one_hour_before) {
    return [];
  }

  const nowMs = now.getTime();
  const minTime = nowMs + 45 * 60 * 1000; // > 45 minutes
  const maxTime = nowMs + 75 * 60 * 1000; // <= 75 minutes
  const allowedDivisions = new Set(userProfile.alert_divisions);

  return contests
    .filter((c) => {
      if (c.phase !== "BEFORE" || !c.startTime) return false;
      const startMs = Date.parse(c.startTime);
      if (Number.isNaN(startMs)) return false;

      // Window check (exclusive min, inclusive max)
      if (startMs <= minTime || startMs > maxTime) return false;

      // Division check
      const div = c.division || "other";
      if (!allowedDivisions.has(div)) return false;

      // Revision-aware dedup check
      const key = buildNotificationSentKey(
        userProfile.user_id,
        c.id,
        "one_hour",
        c.revision ?? 0
      );
      if (sentKeys.has(key)) return false;

      return true;
    })
    .sort((a, b) => Date.parse(a.startTime!) - Date.parse(b.startTime!));
}

function formatLocalTimeOnly(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toUTCString();
  }
}

function formatDurationHhMm(durationSeconds?: number | null): string {
  if (!durationSeconds || durationSeconds <= 0) return "";
  const hours = Math.floor(durationSeconds / 3600);
  const minutes = Math.floor((durationSeconds % 3600) / 60);
  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}

function getContestUrl(contestId: string): string {
  const cfId = contestId.replace(/^cf:/, "");
  return `https://codeforces.com/contest/${cfId}`;
}

/**
 * Formats plain text morning digest message (NO Markdown / HTML parse mode).
 */
export function formatDigestMessage(
  contests: ContestItem[],
  timeZone: string
): string {
  if (contests.length === 0) return "";

  const lines: string[] = [
    `CpLore Contest Digest`,
    `You have ${contests.length} Codeforces round${contests.length === 1 ? "" : "s"} scheduled today:`,
    "",
  ];

  contests.forEach((c, idx) => {
    const startStr = c.startTime
      ? formatLocalTimeOnly(new Date(c.startTime), timeZone)
      : "Time TBD";
    const durationStr = formatDurationHhMm(c.durationSeconds);
    const div = c.division || "other";
    const url = getContestUrl(c.id);

    lines.push(
      `${idx + 1}. ${c.name}`,
      `   Start: ${startStr}${durationStr ? ` (${durationStr})` : ""}`,
      `   Division: ${div}`,
      `   ${url}`,
      ""
    );
  });

  lines.push("Good luck in your rounds!");
  return lines.join("\n");
}

/**
 * Formats plain text 1-hour reminder message (NO Markdown / HTML parse mode).
 */
export function formatReminderMessage(
  contest: ContestItem,
  timeZone: string
): string {
  const startStr = contest.startTime
    ? formatLocalTimeOnly(new Date(contest.startTime), timeZone)
    : "Soon";
  const durationStr = formatDurationHhMm(contest.durationSeconds);
  const div = contest.division || "other";
  const url = getContestUrl(contest.id);

  return [
    `Contest starting in ~1 hour!`,
    "",
    `${contest.name}`,
    `Start: ${startStr}${durationStr ? ` (${durationStr})` : ""}`,
    `Division: ${div}`,
    `${url}`,
  ].join("\n");
}
