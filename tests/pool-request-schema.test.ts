import { describe, it, expect } from "vitest";
import { parsePoolRequest } from "../lib/sheets/schemas";

describe("/api/sheets/pool body schema", () => {
  it("treats a null or missing body as no filters (was a TypeError -> 500)", () => {
    expect(parsePoolRequest(null)).toMatchObject({ success: true, data: {} });
    expect(parsePoolRequest(undefined)).toMatchObject({ success: true, data: {} });
  });

  it("accepts filters and a positive integer sheetId", () => {
    const r = parsePoolRequest({ filters: { rating_min: 1200 }, sheetId: 42 });
    expect(r.success && r.data).toEqual({ filters: { rating_min: 1200 }, sheetId: 42 });
  });

  it("rejects non-integer, zero, negative and string sheetIds", () => {
    for (const sheetId of [0, -3, 1.5, "12", "12abc", null]) {
      expect(parsePoolRequest({ sheetId }).success).toBe(false);
    }
  });

  it("rejects malformed filters and non-object bodies", () => {
    expect(parsePoolRequest({ filters: { tags: "dp" } }).success).toBe(false);
    expect(parsePoolRequest([]).success).toBe(false);
    expect(parsePoolRequest("x").success).toBe(false);
  });
});
