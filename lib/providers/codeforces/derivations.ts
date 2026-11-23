import { UserRatingChange } from "@/lib/providers/types";
import { RawSubmission } from "./fold";

/**
 * Derives display handle with official capitalization.
 * Hierarchy:
 * 1. First submission's author.members[0].handle
 * 2. Most recent rating change's handle field
 * 3. Fallback to typed handle
 */
export function deriveDisplayHandle(
  submissions: RawSubmission[] | null | undefined,
  ratingHistory: UserRatingChange[] | null | undefined,
  fallbackHandle: string
): string {
  if (submissions && submissions.length > 0) {
    const authorHandle = submissions[0]?.author?.members?.[0]?.handle;
    if (authorHandle && authorHandle.trim().length > 0) {
      return authorHandle;
    }
  }

  if (ratingHistory && ratingHistory.length > 0) {
    const ratingHandle = ratingHistory[ratingHistory.length - 1]?.handle;
    if (ratingHandle && ratingHandle.trim().length > 0) {
      return ratingHandle;
    }
  }

  return fallbackHandle;
}

/**
 * Derives current rating and max rating from rating history.
 * Unrated users return null for both (UI displays "Unrated").
 */
export function deriveRatings(ratingHistory: UserRatingChange[] | null | undefined): {
  rating: number | null;
  maxRating: number | null;
} {
  if (!ratingHistory || ratingHistory.length === 0) {
    return { rating: null, maxRating: null };
  }

  const current = ratingHistory[ratingHistory.length - 1].newRating;
  let max = -Infinity;
  for (const r of ratingHistory) {
    if (r.newRating > max) {
      max = r.newRating;
    }
  }

  return {
    rating: current,
    maxRating: max === -Infinity ? current : max,
  };
}

/**
 * 6-hour refresh decision rule for user.rating.
 * Replaces old info/rating 6h rule.
 */
export function shouldRefreshRating(
  cachedRatingFetchedAt: string | number | null | undefined,
  now: number = Date.now()
): boolean {
  if (!cachedRatingFetchedAt) return true;
  const fetchedAtMs =
    typeof cachedRatingFetchedAt === "number"
      ? cachedRatingFetchedAt
      : new Date(cachedRatingFetchedAt).getTime();
  if (isNaN(fetchedAtMs) || fetchedAtMs <= 0) return true;

  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
  return now - fetchedAtMs >= SIX_HOURS_MS;
}

