import { describe, it, expect } from "vitest";
import {
  problemNoteSchema,
  filterPresetSchema,
  profileUpdateSchema,
} from "../lib/account/schemas";

describe("problemNoteSchema", () => {
  it("validates correct problem note with status and text", () => {
    const valid = {
      problem_id: "cf:1900:A",
      status: "todo",
      note: "Review graph BFS logic before retry",
    };
    const res = problemNoteSchema.safeParse(valid);
    expect(res.success).toBe(true);
  });

  it("permits null or missing status and note", () => {
    const res1 = problemNoteSchema.safeParse({ problem_id: "cf:1900:B" });
    expect(res1.success).toBe(true);

    const res2 = problemNoteSchema.safeParse({
      problem_id: "cf:1900:C",
      status: null,
      note: null,
    });
    expect(res2.success).toBe(true);
  });

  it("rejects invalid status", () => {
    const invalid = {
      problem_id: "cf:1900:A",
      status: "in_progress",
    };
    const res = problemNoteSchema.safeParse(invalid);
    expect(res.success).toBe(false);
  });

  it("rejects notes exceeding 4000 characters", () => {
    const longNote = "a".repeat(4001);
    const res = problemNoteSchema.safeParse({
      problem_id: "cf:1900:A",
      note: longNote,
    });
    expect(res.success).toBe(false);
  });
});

describe("filterPresetSchema", () => {
  it("validates correct filter preset", () => {
    const valid = {
      name: "My Div 2 Upsolves",
      filters: {
        status: ["upsolved"],
        divisions: ["div2"],
      },
    };
    const res = filterPresetSchema.safeParse(valid);
    expect(res.success).toBe(true);
  });

  it("rejects empty or whitespace preset name", () => {
    const res1 = filterPresetSchema.safeParse({
      name: "",
      filters: {},
    });
    expect(res1.success).toBe(false);

    const res2 = filterPresetSchema.safeParse({
      name: "   ",
      filters: {},
    });
    expect(res2.success).toBe(false);
  });

  it("rejects preset name longer than 60 characters", () => {
    const res = filterPresetSchema.safeParse({
      name: "a".repeat(61),
      filters: {},
    });
    expect(res.success).toBe(false);
  });

  it("rejects filters JSON payload larger than 8000 octets", () => {
    const hugeObject: Record<string, string> = {};
    for (let i = 0; i < 200; i++) {
      hugeObject[`key_${i}`] = "x".repeat(50);
    }
    const res = filterPresetSchema.safeParse({
      name: "Huge Preset",
      filters: hugeObject,
    });
    expect(res.success).toBe(false);
  });
});

describe("profileUpdateSchema", () => {
  it("validates valid IANA timezones", () => {
    expect(
      profileUpdateSchema.safeParse({ timezone: "Asia/Kolkata" }).success
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({ timezone: "UTC" }).success
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({ timezone: "America/New_York" }).success
    ).toBe(true);
  });

  it("rejects invalid IANA timezones", () => {
    expect(
      profileUpdateSchema.safeParse({ timezone: "Mars/Olympus_Mons" }).success
    ).toBe(false);
    expect(
      profileUpdateSchema.safeParse({ timezone: "InvalidTimezone" }).success
    ).toBe(false);
  });

  it("validates alert hour boundaries (0-23)", () => {
    expect(
      profileUpdateSchema.safeParse({ alert_hour: 0 }).success
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({ alert_hour: 23 }).success
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({ alert_hour: -1 }).success
    ).toBe(false);
    expect(
      profileUpdateSchema.safeParse({ alert_hour: 24 }).success
    ).toBe(false);
  });

  it("validates alert divisions subset", () => {
    expect(
      profileUpdateSchema.safeParse({
        alert_divisions: ["div1", "div2", "edu"],
      }).success
    ).toBe(true);

    expect(
      profileUpdateSchema.safeParse({
        alert_divisions: ["div1", "nonexistent_div"],
      }).success
    ).toBe(false);
  });
});
