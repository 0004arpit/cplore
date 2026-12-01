import { describe, it, expect } from "vitest";
import { fetchAllPages } from "../lib/supabase/paging";

/** Fake PostgREST table that, like the real API, never returns more than `cap` rows. */
function fakeTable(total: number, cap = 1000) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: Array<[number, number]> = [];
  const fetchPage = async (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + cap, rows.length);
    return { data: rows.slice(from, end), error: null };
  };
  return { fetchPage, calls };
}

describe("fetchAllPages (PostgREST 1000-row cap)", () => {
  it("returns all 11,541 rows across 12 ordered range requests", async () => {
    const { fetchPage, calls } = fakeTable(11_541);
    const rows = await fetchAllPages(fetchPage);
    expect(rows).toHaveLength(11_541);
    expect(rows[11_540]).toEqual({ id: 11_540 });
    expect(calls).toHaveLength(12);
    expect(calls[0]).toEqual([0, 999]);
    expect(calls[11]).toEqual([11_000, 11_999]);
  });

  it("issues one extra request when the total is an exact multiple of the page size", async () => {
    const { fetchPage, calls } = fakeTable(2000);
    expect(await fetchAllPages(fetchPage)).toHaveLength(2000);
    expect(calls).toHaveLength(3);
  });

  it("handles empty tables and null data", async () => {
    expect(await fetchAllPages(async () => ({ data: null, error: null }))).toEqual([]);
  });

  it("throws instead of returning a silently truncated result when a page fails", async () => {
    let n = 0;
    const failing = async (from: number, to: number) => {
      n++;
      if (n === 2) return { data: null, error: { message: "timeout" } };
      return { data: Array.from({ length: to - from + 1 }, (_, i) => from + i), error: null };
    };
    await expect(fetchAllPages(failing)).rejects.toThrow("rows 1000-1999: timeout");
  });

  it("stops at maxPages instead of looping forever", async () => {
    const endless = async (from: number, to: number) => ({
      data: Array.from({ length: to - from + 1 }, () => 0),
      error: null,
    });
    await expect(fetchAllPages(endless, 10, 3)).rejects.toThrow("exceeded 3 pages");
  });
});
