/**
 * Pure date and timezone helpers for Sheets and Daily Sets.
 */

/**
 * Returns the local date string (YYYY-MM-DD) for a given Date in the target IANA timezone.
 * Defaults to 'UTC' if timezone is invalid or omitted.
 */
export function getLocalDate(date: Date = new Date(), timezone = "UTC"): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(date); // en-CA produces YYYY-MM-DD
  } catch {
    // Fallback to UTC on invalid timezone string
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Computes the UTC start and end ISO timestamps for a given local date string (YYYY-MM-DD)
 * in the specified IANA timezone: [date 00:00:00.000, date + 1 day 00:00:00.000).
 * Handles DST transitions, 23-hour and 25-hour days, and non-standard offsets accurately.
 */
export function getLocalDateWindow(
  dateStr: string,
  timezone = "UTC"
): { startIso: string; endIso: string } {
  const [year, month, day] = dateStr.split("-").map((s) => parseInt(s, 10));
  const baseUtc = Date.UTC(year, month - 1, day, 0, 0, 0);

  // Binary search for exact start of local day (first millisecond where local date === dateStr)
  let low = baseUtc - 15 * 3600_000;
  let high = baseUtc + 15 * 3600_000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (getLocalDate(new Date(mid), timezone) < dateStr) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const tzStartMs = low;

  // Next calendar day string
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  const nextDateStr = nextDate.toISOString().slice(0, 10);

  // Binary search for end of local day (first millisecond where local date >= nextDateStr)
  low = tzStartMs + 20 * 3600_000;
  high = tzStartMs + 28 * 3600_000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (getLocalDate(new Date(mid), timezone) < nextDateStr) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const tzEndMs = low;

  return {
    startIso: new Date(tzStartMs).toISOString(),
    endIso: new Date(tzEndMs).toISOString(),
  };
}

/**
 * Computes the timezone offset in milliseconds for a given date and timezone.
 * Positive if local time is ahead of UTC (e.g. UTC+5:30 -> +19,800,000 ms).
 */
export function getTimezoneOffsetMs(date: Date, timezone: string): number {
  try {
    const utcStr = date.toLocaleString("en-US", { timeZone: "UTC" });
    const tzStr = date.toLocaleString("en-US", { timeZone: timezone });
    return new Date(tzStr).getTime() - new Date(utcStr).getTime();
  } catch {
    return 0;
  }
}

/**
 * Checks if a submission timestamp (ISO or ms) occurred on the calendar day of set_date
 * in the sheet's timezone ([set_date 00:00, set_date + 1 day 00:00)).
 */
export function isSubmissionOnSetDate(
  submissionTime: string | number,
  setDate: string,
  timezone: string
): boolean {
  const subDate = typeof submissionTime === "number" ? new Date(submissionTime) : new Date(submissionTime);
  const subLocalDate = getLocalDate(subDate, timezone);
  return subLocalDate === setDate;
}
