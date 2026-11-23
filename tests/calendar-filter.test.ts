import { describe, it, expect } from "vitest";
import {
  filterUpcomingContests,
  getTodayContests,
  formatDuration,
  formatCountdown,
  buildGoogleCalendarUrl,
  getLocalDateString,
  getLocalYearMonth,
} from "../lib/calendar/filter";
import { NormalizedContest } from "../lib/providers/types";

function makeContest(overrides: Partial<NormalizedContest> = {}): NormalizedContest {
  return {
    id: "cf:2000",
    platform: "codeforces",
    name: "Codeforces Round 2000 (Div. 2)",
    type: "CF",
    division: "div2",
    phase: "BEFORE",
    start_time: "2026-11-25T14:35:00.000Z",
    duration_seconds: 7200,
    url: "https://codeforces.com/contest/2000",
    revision: 0,
    updated_at: "2026-11-23T12:00:00.000Z",
    ...overrides,
  };
}

describe("Calendar Pure Logic & Time-Window Filtering", () => {
  describe("Timezone Date Utilities", () => {
    it("returns correct local date string across timezones", () => {
      // 2026-11-23 20:00:00 UTC is:
      // - 2026-11-23 in UTC
      // - 2026-11-24 01:30 in Asia/Kolkata (UTC+5:30)
      // - 2026-11-23 15:00 in America/New_York (UTC-5)
      const d = new Date("2026-11-23T20:00:00.000Z");

      expect(getLocalDateString(d, "UTC")).toBe("2026-11-23");
      expect(getLocalDateString(d, "Asia/Kolkata")).toBe("2026-11-24");
      expect(getLocalDateString(d, "America/New_York")).toBe("2026-11-23");
    });

    it("extracts local year and month correctly", () => {
      const d = new Date("2026-11-30T23:30:00.000Z");
      // In Asia/Kolkata, this is 2026-12-01 05:00 AM!
      expect(getLocalYearMonth(d, "UTC")).toEqual({ year: 2026, month: 11 });
      expect(getLocalYearMonth(d, "Asia/Kolkata")).toEqual({ year: 2026, month: 12 });
    });
  });

  describe("filterUpcomingContests", () => {
    const fixedNow = new Date("2026-11-23T10:00:00.000Z");

    const sampleContests: NormalizedContest[] = [
      makeContest({
        id: "cf:1",
        name: "Today Contest",
        division: "div2",
        start_time: "2026-11-23T14:35:00.000Z",
      }),
      makeContest({
        id: "cf:2",
        name: "In 3 Days Contest",
        division: "edu",
        start_time: "2026-11-26T14:35:00.000Z",
      }),
      makeContest({
        id: "cf:3",
        name: "Next Month Contest",
        division: "global",
        start_time: "2026-12-10T14:35:00.000Z",
      }),
      makeContest({
        id: "cf:4",
        name: "Finished Contest",
        phase: "FINISHED",
        start_time: "2026-11-20T14:35:00.000Z",
      }),
      makeContest({
        id: "cf:5",
        name: "Null Start Time Contest",
        phase: "BEFORE",
        start_time: null,
      }),
    ];

    it("excludes non-BEFORE and null start_time contests", () => {
      const result = filterUpcomingContests(sampleContests, { now: fixedNow });
      expect(result.map((c) => c.id)).toEqual(["cf:1", "cf:2", "cf:3"]);
    });

    it("filters for 'today' in specified timezone", () => {
      const result = filterUpcomingContests(sampleContests, {
        timeFilter: "today",
        now: fixedNow,
        timeZone: "UTC",
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("cf:1");
    });

    it("filters for 'next7' days", () => {
      const result = filterUpcomingContests(sampleContests, {
        timeFilter: "next7",
        now: fixedNow,
        timeZone: "UTC",
      });
      expect(result.map((c) => c.id)).toEqual(["cf:1", "cf:2"]);
    });

    it("filters for 'month' (current calendar month in timezone)", () => {
      const result = filterUpcomingContests(sampleContests, {
        timeFilter: "month",
        now: fixedNow,
        timeZone: "UTC",
      });
      expect(result.map((c) => c.id)).toEqual(["cf:1", "cf:2"]);
    });

    it("filters for 'custom' date range", () => {
      const result = filterUpcomingContests(sampleContests, {
        timeFilter: "custom",
        from: "2026-11-25",
        to: "2026-12-15",
        now: fixedNow,
        timeZone: "UTC",
      });
      expect(result.map((c) => c.id)).toEqual(["cf:2", "cf:3"]);
    });

    it("filters by divisions", () => {
      const result = filterUpcomingContests(sampleContests, {
        divisions: ["edu", "global"],
        now: fixedNow,
      });
      expect(result.map((c) => c.id)).toEqual(["cf:2", "cf:3"]);
    });
  });

  describe("getTodayContests", () => {
    it("returns contests starting on today's local date", () => {
      const now = new Date("2026-11-23T10:00:00.000Z");
      const contests = [
        makeContest({ id: "cf:1", start_time: "2026-11-23T15:00:00.000Z" }),
        makeContest({ id: "cf:2", start_time: "2026-11-24T15:00:00.000Z" }),
      ];

      const today = getTodayContests(contests, now, "UTC");
      expect(today).toHaveLength(1);
      expect(today[0].id).toBe("cf:1");
    });
  });

  describe("formatDuration", () => {
    it("formats seconds to hours and minutes", () => {
      expect(formatDuration(7200)).toBe("2h 00m");
      expect(formatDuration(9000)).toBe("2h 30m");
      expect(formatDuration(10800)).toBe("3h 00m");
      expect(formatDuration(5400)).toBe("1h 30m");
      expect(formatDuration(null)).toBe("2h 00m");
      expect(formatDuration(0)).toBe("2h 00m");
    });
  });

  describe("formatCountdown", () => {
    const nowMs = 1700000000000;

    it("returns 'Starting now' if time has passed", () => {
      expect(formatCountdown(nowMs - 5000, nowMs)).toBe("Starting now");
      expect(formatCountdown(nowMs, nowMs)).toBe("Starting now");
    });

    it("returns 'in < 1m' if less than 60 seconds remain", () => {
      expect(formatCountdown(nowMs + 30000, nowMs)).toBe("in < 1m");
    });

    it("returns minutes when under an hour", () => {
      expect(formatCountdown(nowMs + 42 * 60 * 1000, nowMs)).toBe("in 42m");
    });

    it("returns hours and minutes when under 24 hours", () => {
      expect(formatCountdown(nowMs + (3 * 3600 + 15 * 60) * 1000, nowMs)).toBe("in 3h 15m");
    });

    it("returns days, hours, and minutes when 24+ hours", () => {
      expect(formatCountdown(nowMs + (2 * 86400 + 4 * 3600 + 15 * 60) * 1000, nowMs)).toBe("in 2d 4h 15m");
    });
  });

  describe("buildGoogleCalendarUrl", () => {
    it("generates a valid Google Calendar template URL with UTC start and end", () => {
      const contest = makeContest({
        name: "Codeforces Round 1000 (Div. 2)",
        start_time: "2026-11-25T14:35:00.000Z",
        duration_seconds: 7200,
        division: "div2",
        url: "https://codeforces.com/contest/2000",
      });

      const url = buildGoogleCalendarUrl(contest);
      expect(url).toContain("https://calendar.google.com/calendar/render?action=TEMPLATE");
      expect(url).toContain("text=Codeforces+Round+1000+%28Div.+2%29");
      expect(url).toContain("dates=20261125T143500Z%2F20261125T163500Z");
      expect(url).toContain("location=https%3A%2F%2Fcodeforces.com%2Fcontest%2F2000");
      expect(url).toContain("details=Division%3A+Div.+2");
    });
  });
});
