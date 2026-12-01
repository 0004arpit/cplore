import { describe, it, expect } from "vitest";
import {
  assessDatabaseSize,
  formatDatabaseSizeLog,
  SUPABASE_FREE_DB_LIMIT_BYTES,
} from "../lib/ops/db-size";

describe("free-tier database size warning", () => {
  it("is ok below 80% of 500 MB", () => {
    const a = assessDatabaseSize(120_000_000);
    expect(a).toEqual({ bytes: 120_000_000, limitBytes: SUPABASE_FREE_DB_LIMIT_BYTES, usedPercent: 24, level: "ok" });
    expect(formatDatabaseSizeLog(a!)).not.toMatch(/WARNING/);
  });

  it("warns from exactly 80% upward", () => {
    expect(assessDatabaseSize(399_999_999)?.level).toBe("ok");
    expect(assessDatabaseSize(400_000_000)?.level).toBe("warn");
    const a = assessDatabaseSize(480_000_000)!;
    expect(a.usedPercent).toBe(96);
    expect(formatDatabaseSizeLog(a)).toMatch(/WARNING/);
  });

  it("returns null for values the RPC should never produce", () => {
    expect(assessDatabaseSize(Number.NaN)).toBeNull();
    expect(assessDatabaseSize(-1)).toBeNull();
    expect(assessDatabaseSize(Number("not a number"))).toBeNull();
  });
});
