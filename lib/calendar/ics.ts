import { NormalizedContest } from "../providers/types";
import { DIVISION_LABELS } from "./filter";

export interface IcsFeedOptions {
  calendarName?: string;
  prodId?: string;
  now?: Date;
}

/**
 * Escapes characters for RFC 5545 text fields:
 * - Backslash (\) -> \\
 * - Semicolon (;) -> \;
 * - Comma (,) -> \,
 * - Line break -> \n
 */
export function escapeIcsText(str: string): string {
  if (!str) return "";
  return str
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Formats a Date or ISO string into UTC iCalendar format: YYYYMMDDTHHMMSSZ.
 */
export function formatIcsDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/**
 * Folds lines longer than 75 octets (bytes) per RFC 5545 Section 3.1.
 * Continuation lines are preceded by CRLF + a single space.
 */
export function foldIcsLine(line: string, maxBytes = 75): string {
  const encoder = new TextEncoder();
  const lineBytes = encoder.encode(line);

  if (lineBytes.length <= maxBytes) {
    return line;
  }

  const chunks: string[] = [];
  let currentStart = 0;

  while (currentStart < line.length) {
    let currentEnd = currentStart;
    let byteCount = 0;
    const limit = chunks.length === 0 ? maxBytes : maxBytes - 1; // 1 byte for leading space on continuation lines

    while (currentEnd < line.length) {
      const code = line.charCodeAt(currentEnd);
      let charLen = 1;
      if (code >= 0xd800 && code <= 0xdbff && currentEnd + 1 < line.length) {
        charLen = 2; // Surrogate pair
      }
      const charBytes = encoder.encode(line.slice(currentEnd, currentEnd + charLen)).length;

      if (byteCount + charBytes > limit) {
        break;
      }

      byteCount += charBytes;
      currentEnd += charLen;
    }

    if (currentEnd === currentStart) {
      currentEnd = currentStart + 1;
    }

    chunks.push(line.slice(currentStart, currentEnd));
    currentStart = currentEnd;
  }

  return chunks.join("\r\n ");
}

/**
 * Serializes a single NormalizedContest into an RFC 5545 VEVENT block.
 */
export function formatContestVevent(
  contest: NormalizedContest,
  dtstampUtc: string
): string[] {
  if (!contest.start_time) return [];

  const startDate = new Date(contest.start_time);
  if (isNaN(startDate.getTime())) return [];

  const durationSec = contest.duration_seconds && contest.duration_seconds > 0 ? contest.duration_seconds : 7200;
  const endDate = new Date(startDate.getTime() + durationSec * 1000);

  const numericId = contest.id.replace(/^cf:/, "");
  const uid = `cf-${numericId}@cplore`;
  const sequence = contest.revision ?? 0;
  const lastModified = contest.updated_at ? formatIcsDate(contest.updated_at) : dtstampUtc;
  const dtstart = formatIcsDate(startDate);
  const dtend = formatIcsDate(endDate);

  const summary = escapeIcsText(contest.name);
  const divisionLabel = contest.division ? DIVISION_LABELS[contest.division] || contest.division : "General";
  const description = escapeIcsText(`Division: ${divisionLabel}\nURL: ${contest.url}\nPlatform: Codeforces`);
  const url = contest.url;

  const lines = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${dtstampUtc}`,
    `LAST-MODIFIED:${lastModified}`,
    `DTSTART:${dtstart}`,
    `DTEND:${dtend}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `URL:${url}`,
    "END:VEVENT",
  ];

  return lines.map((l) => foldIcsLine(l));
}

/**
 * Generates a full RFC 5545 VCALENDAR feed containing all provided contests.
 */
export function generateIcsFeed(
  contests: NormalizedContest[],
  options: IcsFeedOptions = {}
): string {
  const {
    calendarName = "CpLore Codeforces Contests",
    prodId = "-//CpLore//Codeforces Contests//EN",
    now = new Date(),
  } = options;

  const dtstampUtc = formatIcsDate(now);

  const headerLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${prodId}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ].map((l) => foldIcsLine(l));

  const eventLines: string[] = [];
  for (const c of contests) {
    if (c.phase === "BEFORE" && c.start_time) {
      eventLines.push(...formatContestVevent(c, dtstampUtc));
    }
  }

  const footerLines = ["END:VCALENDAR"];

  return [...headerLines, ...eventLines, ...footerLines].join("\r\n") + "\r\n";
}

/**
 * Triggers a client-side file download via Blob and URL.createObjectURL.
 */
export function downloadIcsFile(content: string, filename: string): void {
  if (typeof window === "undefined") return;

  const blob = new Blob([content], { type: "text/calendar;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Generates an .ics file string for a single contest download.
 */
export function generateSingleContestIcs(
  contest: NormalizedContest,
  now = new Date()
): string {
  return generateIcsFeed([contest], {
    calendarName: contest.name,
    now,
  });
}
