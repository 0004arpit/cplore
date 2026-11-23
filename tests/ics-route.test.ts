import { describe, it, expect } from "vitest";
import { parseTypesParam } from "../lib/calendar/types-param";

describe("ICS Route Input Validation (parseTypesParam)", () => {
  it("returns success without divisions when types param is missing or empty", () => {
    expect(parseTypesParam(null)).toEqual({ success: true });
    expect(parseTypesParam("")).toEqual({ success: true });
    expect(parseTypesParam("   ")).toEqual({ success: true });
  });

  it("parses valid comma-separated division keys", () => {
    const res = parseTypesParam("div2,edu");
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.divisions).toEqual(["div2", "edu"]);
    }
  });

  it("handles whitespace around division keys", () => {
    const res = parseTypesParam(" div1_2 , global , codeton ");
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.divisions).toEqual(["div1_2", "global", "codeton"]);
    }
  });

  it("returns error HTTP 400 info when an invalid division key is provided", () => {
    const res = parseTypesParam("div2,invalid_division");
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error).toContain("Invalid division type 'invalid_division'");
      expect(res.error).toContain("Allowed values: div1, div1_2");
    }
  });
});
