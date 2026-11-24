import { describe, it, expect } from "vitest";
import {
  getLocalDate,
  getLocalDateWindow,
  isSubmissionOnSetDate,
} from "../lib/sheets/timezone";

describe("Sheets Timezone Helpers", () => {
  it("getLocalDate returns YYYY-MM-DD in specified timezone", () => {
    // 2026-11-24 23:00 UTC is 2026-11-25 04:30 in Asia/Kolkata (+5:30)
    const d = new Date("2026-11-24T23:00:00Z");
    expect(getLocalDate(d, "UTC")).toBe("2026-11-24");
    expect(getLocalDate(d, "Asia/Kolkata")).toBe("2026-11-25");
  });

  it("isSubmissionOnSetDate correctly identifies solves on local set date", () => {
    const tz = "Asia/Kolkata";
    const setDate = "2026-11-25";

    // 2026-11-24 23:00:00 UTC -> 2026-11-25 04:30:00 IST -> MATCH
    expect(isSubmissionOnSetDate("2026-11-24T23:00:00Z", setDate, tz)).toBe(true);

    // 2026-11-24 17:00:00 UTC -> 2026-11-24 22:30:00 IST -> NO MATCH (previous day)
    expect(isSubmissionOnSetDate("2026-11-24T17:00:00Z", setDate, tz)).toBe(false);
  });

  it("getLocalDateWindow returns 24-hour UTC span for local day", () => {
    const window = getLocalDateWindow("2026-11-24", "UTC");
    expect(window.startIso).toBe("2026-11-24T00:00:00.000Z");
    expect(window.endIso).toBe("2026-11-25T00:00:00.000Z");
  });
});
