import { Division, NormalizedContest } from "../providers/types";

export type CalendarTimeFilter = "all" | "today" | "next7" | "month" | "custom";

export interface CalendarFilterOptions {
  timeFilter?: CalendarTimeFilter;
  from?: string | null; // YYYY-MM-DD
  to?: string | null;   // YYYY-MM-DD
  divisions?: Division[];
  now?: Date;
  timeZone?: string;
}

export const DIVISION_LABELS: Record<Division, string> = {
  div1: "Div. 1",
  div1_2: "Div. 1 + Div. 2",
  div2: "Div. 2",
  div3: "Div. 3",
  div4: "Div. 4",
  edu: "Educational",
  global: "Global",
  codeton: "CodeTON",
  kotlin: "Kotlin Heroes",
  april_fools: "April Fools",
  other: "Other",
};

/**
 * Returns YYYY-MM-DD in the specified timezone using standard en-CA formatting.
 */
export function getLocalDateString(date: Date | string, timeZone = "UTC"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";

  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * Returns the year and 1-based month for a date in the specified timezone.
 */
export function getLocalYearMonth(date: Date | string, timeZone = "UTC"): { year: number; month: number } {
  const d = typeof date === "string" ? new Date(date) : date;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
    });
    const parts = formatter.formatToParts(d);
    const year = parseInt(parts.find((p) => p.type === "year")?.value || "0", 10);
    const month = parseInt(parts.find((p) => p.type === "month")?.value || "0", 10);
    return { year, month };
  } catch {
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
  }
}

/**
 * Filters upcoming contests (phase === 'BEFORE', start_time !== null) by time window, date range, and division.
 */
export function filterUpcomingContests(
  contests: NormalizedContest[],
  options: CalendarFilterOptions = {}
): NormalizedContest[] {
  const {
    timeFilter = "all",
    from = null,
    to = null,
    divisions,
    now = new Date(),
    timeZone = "UTC",
  } = options;

  const nowMs = now.getTime();
  const todayStr = getLocalDateString(now, timeZone);
  const nowYearMonth = getLocalYearMonth(now, timeZone);

  return contests
    .filter((c) => {
      // Must be upcoming and have a valid start time
      if (c.phase !== "BEFORE" || !c.start_time) return false;

      const startTime = new Date(c.start_time);
      const startMs = startTime.getTime();
      if (isNaN(startMs)) return false;

      // Division filter
      if (divisions && divisions.length > 0) {
        if (!divisions.includes(c.division)) return false;
      }

      // Time filter
      const contestDateStr = getLocalDateString(startTime, timeZone);

      if (timeFilter === "today") {
        return contestDateStr === todayStr;
      }

      if (timeFilter === "next7") {
        // Starts between now and now + 7 days
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        return startMs >= nowMs && startMs <= nowMs + sevenDaysMs;
      }

      if (timeFilter === "month") {
        const contestYearMonth = getLocalYearMonth(startTime, timeZone);
        return (
          contestYearMonth.year === nowYearMonth.year &&
          contestYearMonth.month === nowYearMonth.month
        );
      }

      if (timeFilter === "custom") {
        if (from && contestDateStr < from) return false;
        if (to && contestDateStr > to) return false;
        return true;
      }

      // timeFilter === "all"
      return true;
    })
    .sort((a, b) => {
      const timeA = a.start_time ? new Date(a.start_time).getTime() : 0;
      const timeB = b.start_time ? new Date(b.start_time).getTime() : 0;
      return timeA - timeB;
    });
}

/**
 * Returns contests starting on today's local date (for the Today Strip).
 */
export function getTodayContests(
  contests: NormalizedContest[],
  now = new Date(),
  timeZone = "UTC"
): NormalizedContest[] {
  return filterUpcomingContests(contests, {
    timeFilter: "today",
    now,
    timeZone,
  });
}

/**
 * Formats duration in seconds to "Xh Ym" (e.g. 7200 -> "2h 00m", 9000 -> "2h 30m").
 */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds <= 0) {
    return "2h 00m"; // Default Codeforces duration
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}

/**
 * Formats a live countdown relative to startMs (e.g. "in 2d 4h 15m", "in 42m", "Starting now").
 */
export function formatCountdown(startMs: number, nowMs: number = Date.now()): string {
  const diffMs = startMs - nowMs;

  if (diffMs <= 0) {
    return "Starting now";
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 1) {
    return "in < 1m";
  }

  const days = Math.floor(totalMinutes / 1440);
  const remainingMinutesAfterDays = totalMinutes % 1440;
  const hours = Math.floor(remainingMinutesAfterDays / 60);
  const minutes = remainingMinutesAfterDays % 60;

  if (days > 0) {
    return `in ${days}d ${hours}h ${minutes.toString().padStart(2, "0")}m`;
  }

  if (hours > 0) {
    return `in ${hours}h ${minutes.toString().padStart(2, "0")}m`;
  }

  return `in ${minutes}m`;
}

/**
 * Converts a Date to UTC ISO format for Google Calendar (YYYYMMDDTHHMMSSZ).
 */
export function formatUtcForGoogleCalendar(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/**
 * Builds a Google Calendar "Add Event" URL with UTC dates, title, details, and contest link.
 */
export function buildGoogleCalendarUrl(
  contest: Pick<NormalizedContest, "name" | "start_time" | "duration_seconds" | "division" | "url">
): string {
  const startDate = contest.start_time ? new Date(contest.start_time) : new Date();
  const durationSec = contest.duration_seconds && contest.duration_seconds > 0 ? contest.duration_seconds : 7200;
  const endDate = new Date(startDate.getTime() + durationSec * 1000);

  const utcStart = formatUtcForGoogleCalendar(startDate);
  const utcEnd = formatUtcForGoogleCalendar(endDate);

  const divisionLabel = contest.division ? DIVISION_LABELS[contest.division] || contest.division : "General";
  const details = `Division: ${divisionLabel}\nContest URL: ${contest.url}\nPlatform: Codeforces`;

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: contest.name,
    dates: `${utcStart}/${utcEnd}`,
    details,
    location: contest.url,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
