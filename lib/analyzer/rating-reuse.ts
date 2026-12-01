import type { UserRatingChange } from "@/lib/providers/types";

/**
 * An aged refresh costs ONE Codeforces call (user.status); user.rating is refetched
 * only when the cached copy is 6 hours old or more (shouldRefreshRating). This decides,
 * from the Phase 1 context, whether the cached rating history can be reused.
 */
export interface CachedRatingFields {
  not_found?: boolean | null;
  rating_history?: unknown;
  info_fetched_at?: string | null;
}

export interface ReusableRating {
  ratingHistory: UserRatingChange[];
  /** The original fetch time: kept so the 6-hour rule still fires later. */
  infoFetchedAt: string;
}

export function selectReusableRating(
  cachedRow: CachedRatingFields | null | undefined,
  shouldRefresh: boolean
): ReusableRating | null {
  if (shouldRefresh || !cachedRow || cachedRow.not_found) return null;
  if (!Array.isArray(cachedRow.rating_history)) return null;
  if (typeof cachedRow.info_fetched_at !== "string" || !cachedRow.info_fetched_at) return null;
  return {
    ratingHistory: cachedRow.rating_history as UserRatingChange[],
    infoFetchedAt: cachedRow.info_fetched_at,
  };
}
