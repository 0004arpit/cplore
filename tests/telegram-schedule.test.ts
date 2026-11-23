import { describe, it, expect } from "vitest";
import {
  getLocalDateAndHour,
  isInDigestWindow,
  buildNotificationSentKey,
  selectDigestContests,
  selectOneHourReminders,
  formatDigestMessage,
  formatReminderMessage,
  UserAlertProfile,
  ContestItem,
} from "../lib/telegram/schedule";

describe("getLocalDateAndHour", () => {
  it("computes accurate local date and hour across timezones", () => {
    // 2026-11-23T18:00:00Z
    const date = new Date("2026-11-23T18:00:00Z");

    const utc = getLocalDateAndHour(date, "UTC");
    expect(utc.localDate).toBe("2026-11-23");
    expect(utc.localHour).toBe(18);

    // IST is UTC+5:30 -> 23:30 (same day)
    const ist = getLocalDateAndHour(date, "Asia/Kolkata");
    expect(ist.localDate).toBe("2026-11-23");
    expect(ist.localHour).toBe(23);

    // Tokyo is UTC+9 -> 2026-11-24T03:00 (next day)
    const tokyo = getLocalDateAndHour(date, "Asia/Tokyo");
    expect(tokyo.localDate).toBe("2026-11-24");
    expect(tokyo.localHour).toBe(3);

    // New York is UTC-5 -> 13:00 (same day)
    const ny = getLocalDateAndHour(date, "America/New_York");
    expect(ny.localDate).toBe("2026-11-23");
    expect(ny.localHour).toBe(13);
  });

  it("falls back to UTC on invalid timezone string", () => {
    const date = new Date("2026-11-23T10:15:00Z");
    const res = getLocalDateAndHour(date, "Invalid/TimeZone");
    expect(res.localDate).toBe("2026-11-23");
    expect(res.localHour).toBe(10);
  });
});

describe("isInDigestWindow", () => {
  it("evaluates standard morning alert hour (8:00)", () => {
    expect(isInDigestWindow(7, 8)).toBe(false);
    expect(isInDigestWindow(8, 8)).toBe(true);
    expect(isInDigestWindow(9, 8)).toBe(true);
    expect(isInDigestWindow(10, 8)).toBe(true);
    expect(isInDigestWindow(11, 8)).toBe(false);
    expect(isInDigestWindow(20, 8)).toBe(false);
  });

  it("handles wrap-around when alert_hour is near midnight (23:00)", () => {
    expect(isInDigestWindow(22, 23)).toBe(false);
    expect(isInDigestWindow(23, 23)).toBe(true);
    expect(isInDigestWindow(0, 23)).toBe(true);
    expect(isInDigestWindow(1, 23)).toBe(true);
    expect(isInDigestWindow(2, 23)).toBe(false);
  });
});

describe("selectDigestContests", () => {
  // Reference time: 2026-11-23 08:15 UTC
  const now = new Date("2026-11-23T08:15:00Z");

  const defaultProfile: UserAlertProfile = {
    user_id: "user-123",
    timezone: "UTC",
    alerts_enabled: true,
    alert_hour: 8,
    alert_one_hour_before: true,
    alert_divisions: ["div2", "edu"],
  };

  const sampleContests: ContestItem[] = [
    {
      id: "cf:1001",
      name: "Codeforces Round 1001 (Div. 2)",
      division: "div2",
      startTime: "2026-11-23T14:35:00Z", // Today, future
      phase: "BEFORE",
      revision: 1,
    },
    {
      id: "cf:1002",
      name: "Educational Codeforces Round 180",
      division: "edu",
      startTime: "2026-11-23T17:05:00Z", // Today, future
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:1003",
      name: "Codeforces Round 1002 (Div. 1)",
      division: "div1", // Unsubscribed division
      startTime: "2026-11-23T19:00:00Z",
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:1004",
      name: "Codeforces Round 1003 (Div. 2)",
      division: "div2",
      startTime: "2026-11-24T14:35:00Z", // Tomorrow
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:1000",
      name: "Past Contest",
      division: "div2",
      startTime: "2026-11-23T07:00:00Z", // Earlier today
      phase: "BEFORE",
      revision: 0,
    },
  ];

  it("selects contests scheduled today matching subscribed divisions", () => {
    const sentKeys = new Set<string>();
    const selected = selectDigestContests(sampleContests, now, defaultProfile, sentKeys);
    expect(selected.map((c) => c.id)).toEqual(["cf:1001", "cf:1002"]);
  });

  it("skips contests already present in sentKeys for same revision", () => {
    const sentKeys = new Set<string>([
      buildNotificationSentKey(defaultProfile.user_id, "cf:1001", "digest", 1),
    ]);
    const selected = selectDigestContests(sampleContests, now, defaultProfile, sentKeys);
    expect(selected.map((c) => c.id)).toEqual(["cf:1002"]);
  });

  it("re-alerts a rescheduled contest when its revision increases", () => {
    // Old revision 0 was sent; new revision is 1
    const sentKeys = new Set<string>([
      buildNotificationSentKey(defaultProfile.user_id, "cf:1001", "digest", 0),
    ]);
    const selected = selectDigestContests(sampleContests, now, defaultProfile, sentKeys);
    expect(selected.map((c) => c.id)).toEqual(["cf:1001", "cf:1002"]);
  });

  it("returns empty when alerts_enabled is false", () => {
    const disabledProfile = { ...defaultProfile, alerts_enabled: false };
    const selected = selectDigestContests(sampleContests, now, disabledProfile, new Set());
    expect(selected).toEqual([]);
  });

  it("returns empty when outside digest window", () => {
    const lateProfile = { ...defaultProfile, alert_hour: 12 }; // now is 8:15, window is 12..15
    const selected = selectDigestContests(sampleContests, now, lateProfile, new Set());
    expect(selected).toEqual([]);
  });
});

describe("selectOneHourReminders", () => {
  // Reference time: 2026-11-23 13:00:00Z
  const now = new Date("2026-11-23T13:00:00Z");

  const defaultProfile: UserAlertProfile = {
    user_id: "user-123",
    timezone: "UTC",
    alerts_enabled: true,
    alert_hour: 8,
    alert_one_hour_before: true,
    alert_divisions: ["div2"],
  };

  const sampleContests: ContestItem[] = [
    {
      id: "cf:2001",
      name: "Round in exactly 45 min",
      division: "div2",
      startTime: "2026-11-23T13:45:00Z", // Exactly 45m (excluded: > 45m required)
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:2002",
      name: "Round in 60 min",
      division: "div2",
      startTime: "2026-11-23T14:00:00Z", // 60m (included)
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:2003",
      name: "Round in exactly 75 min",
      division: "div2",
      startTime: "2026-11-23T14:15:00Z", // 75m (included: <= 75m)
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:2004",
      name: "Round in 76 min",
      division: "div2",
      startTime: "2026-11-23T14:16:00Z", // 76m (excluded: > 75m)
      phase: "BEFORE",
      revision: 0,
    },
    {
      id: "cf:2005",
      name: "Round in 60 min (unsubscribed division)",
      division: "edu",
      startTime: "2026-11-23T14:00:00Z",
      phase: "BEFORE",
      revision: 0,
    },
  ];

  it("selects contests strictly in (now + 45 min, now + 75 min]", () => {
    const selected = selectOneHourReminders(sampleContests, now, defaultProfile, new Set());
    expect(selected.map((c) => c.id)).toEqual(["cf:2002", "cf:2003"]);
  });

  it("skips reminders already in sentKeys", () => {
    const sentKeys = new Set<string>([
      buildNotificationSentKey(defaultProfile.user_id, "cf:2002", "one_hour", 0),
    ]);
    const selected = selectOneHourReminders(sampleContests, now, defaultProfile, sentKeys);
    expect(selected.map((c) => c.id)).toEqual(["cf:2003"]);
  });

  it("returns empty when alert_one_hour_before is false", () => {
    const noReminderProfile = { ...defaultProfile, alert_one_hour_before: false };
    const selected = selectOneHourReminders(sampleContests, now, noReminderProfile, new Set());
    expect(selected).toEqual([]);
  });
});

describe("formatDigestMessage & formatReminderMessage", () => {
  const contest: ContestItem = {
    id: "cf:2040",
    name: "Codeforces Round 990 (Div. 2)",
    division: "div2",
    startTime: "2026-11-23T14:35:00Z",
    durationSeconds: 7200,
    phase: "BEFORE",
    revision: 0,
  };

  it("formats plain text digest without markdown parse syntax", () => {
    const msg = formatDigestMessage([contest], "UTC");
    expect(msg).toContain("CpLore Contest Digest");
    expect(msg).toContain("Codeforces Round 990 (Div. 2)");
    expect(msg).toContain("https://codeforces.com/contest/2040");
    expect(msg).toContain("Division: div2");
    expect(msg).toContain("2h 00m");
    // Ensure no markdown characters that could break Telegram parse mode
    expect(msg).not.toContain("*");
    expect(msg).not.toContain("`");
    expect(msg).not.toContain("[");
  });

  it("formats plain text reminder message without markdown", () => {
    const msg = formatReminderMessage(contest, "UTC");
    expect(msg).toContain("Contest starting in ~1 hour!");
    expect(msg).toContain("Codeforces Round 990 (Div. 2)");
    expect(msg).toContain("https://codeforces.com/contest/2040");
    expect(msg).not.toContain("*");
    expect(msg).not.toContain("`");
  });
});
