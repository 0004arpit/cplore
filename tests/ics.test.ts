import { describe, it, expect } from "vitest";
import {
  escapeIcsText,
  formatIcsDate,
  foldIcsLine,
  generateIcsFeed,
  generateSingleContestIcs,
} from "../lib/calendar/ics";
import { NormalizedContest } from "../lib/providers/types";

function makeContest(overrides: Partial<NormalizedContest> = {}): NormalizedContest {
  return {
    id: "cf:1900",
    platform: "codeforces",
    name: "Codeforces Round 1900 (Div. 2)",
    type: "CF",
    division: "div2",
    phase: "BEFORE",
    start_time: "2026-11-25T14:35:00.000Z",
    duration_seconds: 7200,
    url: "https://codeforces.com/contest/1900",
    revision: 2,
    updated_at: "2026-11-23T12:00:00.000Z",
    ...overrides,
  };
}

describe("RFC 5545 iCalendar (.ics) Generator", () => {
  describe("escapeIcsText", () => {
    it("escapes backslashes, semicolons, commas, and newlines", () => {
      const input = "Problem 1; Part 2, Step 3\\4\nLine 2\r\nLine 3";
      const expected = "Problem 1\\; Part 2\\, Step 3\\\\4\\nLine 2\\nLine 3";
      expect(escapeIcsText(input)).toBe(expected);
    });

    it("handles empty or blank strings safely", () => {
      expect(escapeIcsText("")).toBe("");
    });
  });

  describe("formatIcsDate", () => {
    it("formats Date into UTC YYYYMMDDTHHMMSSZ", () => {
      const d = new Date("2026-11-25T14:35:00.000Z");
      expect(formatIcsDate(d)).toBe("20261125T143500Z");
    });
  });

  describe("foldIcsLine", () => {
    it("does not fold lines <= 75 octets", () => {
      const line = "SUMMARY:Codeforces Round 1900 (Div. 2)";
      expect(foldIcsLine(line)).toBe(line);
    });

    it("folds lines exceeding 75 octets with CRLF followed by a space", () => {
      const line = "SUMMARY:This is a very long contest title that will easily exceed the standard RFC 5545 seventy-five octet line length limit for calendars";
      const folded = foldIcsLine(line, 75);

      const parts = folded.split("\r\n");
      expect(parts.length).toBeGreaterThan(1);
      // Every continuation line must start with a space
      for (let i = 1; i < parts.length; i++) {
        expect(parts[i].startsWith(" ")).toBe(true);
      }

      // Reconstructed content (removing \r\n and the leading space) must match original
      const reconstructed = parts[0] + parts.slice(1).map((p) => p.slice(1)).join("");
      expect(reconstructed).toBe(line);
    });
  });

  describe("generateIcsFeed", () => {
    const fixedNow = new Date("2026-11-23T10:00:00.000Z");

    it("generates valid RFC 5545 VCALENDAR with CRLF line endings", () => {
      const contest = makeContest();
      const ics = generateIcsFeed([contest], { now: fixedNow });

      expect(ics.endsWith("\r\n")).toBe(true);
      expect(ics).toContain("BEGIN:VCALENDAR\r\n");
      expect(ics).toContain("VERSION:2.0\r\n");
      expect(ics).toContain("PRODID:-//CpLore//Codeforces Contests//EN\r\n");
      expect(ics).toContain("CALSCALE:GREGORIAN\r\n");
      expect(ics).toContain("METHOD:PUBLISH\r\n");
      expect(ics).toContain("X-WR-CALNAME:CpLore Codeforces Contests\r\n");
      expect(ics).toContain("END:VCALENDAR\r\n");

      // Verify VEVENT fields
      expect(ics).toContain("BEGIN:VEVENT\r\n");
      expect(ics).toContain("UID:cf-1900@cplore\r\n");
      expect(ics).toContain("SEQUENCE:2\r\n");
      expect(ics).toContain("DTSTAMP:20261123T100000Z\r\n");
      expect(ics).toContain("LAST-MODIFIED:20261123T120000Z\r\n");
      expect(ics).toContain("DTSTART:20261125T143500Z\r\n");
      expect(ics).toContain("DTEND:20261125T163500Z\r\n"); // 14:35 + 7200s (2h) = 16:35
      expect(ics).toContain("SUMMARY:Codeforces Round 1900 (Div. 2)\r\n");
      // Description is folded at 75 octets with CRLF + space
      expect(ics).toContain("DESCRIPTION:Division: Div. 2\\nURL: https://codeforces.com/contest/1900\\nPla\r\n tform: Codeforces\r\n");
      expect(ics).toContain("URL:https://codeforces.com/contest/1900\r\n");
      expect(ics).toContain("END:VEVENT\r\n");
    });

    it("falls back to +2h duration if duration_seconds is null", () => {
      const contest = makeContest({
        duration_seconds: null,
        start_time: "2026-11-25T10:00:00.000Z",
      });
      const ics = generateIcsFeed([contest], { now: fixedNow });
      expect(ics).toContain("DTSTART:20261125T100000Z\r\n");
      expect(ics).toContain("DTEND:20261125T120000Z\r\n");
    });

    it("returns empty VCALENDAR when no upcoming contests match", () => {
      const finishedContest = makeContest({ phase: "FINISHED" });
      const ics = generateIcsFeed([finishedContest], { now: fixedNow });

      expect(ics).toContain("BEGIN:VCALENDAR\r\n");
      expect(ics).not.toContain("BEGIN:VEVENT");
      expect(ics).toContain("END:VCALENDAR\r\n");
    });

    it("generates a single contest .ics file correctly", () => {
      const contest = makeContest({ name: "Single Contest" });
      const ics = generateSingleContestIcs(contest, fixedNow);

      expect(ics).toContain("X-WR-CALNAME:Single Contest\r\n");
      expect(ics).toContain("SUMMARY:Single Contest\r\n");
      expect(ics).toContain("UID:cf-1900@cplore\r\n");
    });
  });
});
