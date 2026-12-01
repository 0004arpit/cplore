/**
 * Free-tier storage warning. Supabase Free stops writes once the database passes
 * 500 MB, so the nightly sync logs the size every day and a warning from 80% upward.
 * Pure: the caller fetches the byte count through the service-role db_size_bytes() RPC.
 */

/** Supabase Free database limit; decimal megabytes, the conservative reading. */
export const SUPABASE_FREE_DB_LIMIT_BYTES = 500 * 1000 * 1000;
export const DB_SIZE_WARN_FRACTION = 0.8;

export interface DatabaseSizeAssessment {
  bytes: number;
  limitBytes: number;
  usedPercent: number;
  level: "ok" | "warn";
}

export function assessDatabaseSize(
  bytes: number,
  limitBytes: number = SUPABASE_FREE_DB_LIMIT_BYTES,
  warnFraction: number = DB_SIZE_WARN_FRACTION
): DatabaseSizeAssessment | null {
  if (!Number.isFinite(bytes) || bytes < 0 || limitBytes <= 0) return null;
  const usedPercent = Math.round((bytes / limitBytes) * 1000) / 10;
  return {
    bytes,
    limitBytes,
    usedPercent,
    level: bytes >= limitBytes * warnFraction ? "warn" : "ok",
  };
}

export function formatDatabaseSizeLog(a: DatabaseSizeAssessment): string {
  const mb = (a.bytes / 1_000_000).toFixed(1);
  const base = `[DB_SIZE] ${mb} MB used (${a.usedPercent}% of the ${a.limitBytes / 1_000_000} MB free tier)`;
  return a.level === "warn"
    ? `${base}. WARNING: above ${DB_SIZE_WARN_FRACTION * 100}%; free space before writes stop.`
    : base;
}
