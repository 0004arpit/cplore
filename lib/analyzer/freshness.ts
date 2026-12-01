/**
 * A cached Codeforces answer is "fresh" only if it was fetched less than 10 minutes ago.
 * Anything older (or with a missing/invalid timestamp) must never be served as current.
 */
export const FRESH_WINDOW_MS = 10 * 60 * 1000;

export function isFreshFetchedAt(
  fetchedAt: string | null | undefined,
  nowMs: number
): boolean {
  if (!fetchedAt) return false;
  const fetchedMs = Date.parse(fetchedAt);
  if (Number.isNaN(fetchedMs)) return false;
  const age = nowMs - fetchedMs;
  return age >= 0 && age < FRESH_WINDOW_MS;
}
