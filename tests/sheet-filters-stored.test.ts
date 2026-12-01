import { describe, it, expect } from "vitest";
import { parseStoredSheetFilters, withValidatedFilters } from "../lib/sheets/schemas";
import { matchesFilters } from "../lib/sheets/picker";

describe("stored sheet filters are re-validated on every server read", () => {
  it("keeps valid filters", () => {
    const f = { rating_min: 1200, rating_max: 1600, tags: ["dp"], tag_mode: "any" as const };
    expect(parseStoredSheetFilters(f)).toEqual(f);
  });

  it("falls back to {} for a PostgREST-written malformed shape (tags as a string)", () => {
    const bad = { tags: "dp" };
    const safe = parseStoredSheetFilters(bad);
    expect(safe).toEqual({});
    // The original crash: matchesFilters called filters.tags.some on a string.
    expect(() => matchesFilters({ id: "cf:1:A", canonical_id: "cf:1:A", tags: ["dp"] }, safe)).not.toThrow();
  });

  it("falls back to {} for null, arrays, out-of-range numbers and non-objects", () => {
    expect(parseStoredSheetFilters(null)).toEqual({});
    expect(parseStoredSheetFilters(undefined)).toEqual({});
    expect(parseStoredSheetFilters([1, 2])).toEqual({});
    expect(parseStoredSheetFilters("x")).toEqual({});
    expect(parseStoredSheetFilters({ rating_min: 99999 })).toEqual({});
  });

  it("strips unknown keys", () => {
    expect(parseStoredSheetFilters({ rating_min: 1000, evil: true })).toEqual({ rating_min: 1000 });
  });

  it("withValidatedFilters keeps the rest of the row", () => {
    const row = { id: 7, name: "S", problems_per_day: 3, filters: { tags: 5 } };
    expect(withValidatedFilters(row)).toEqual({ id: 7, name: "S", problems_per_day: 3, filters: {} });
  });
});
