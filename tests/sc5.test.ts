import { describe, it, expect } from "vitest";
import {
  deriveDisplayHandle,
  deriveRatings,
  shouldRefreshRating,
} from "../lib/providers/codeforces/derivations";
import { UserRatingChange } from "../lib/providers/types";
import { RawSubmission } from "../lib/providers/codeforces/fold";

describe("Rating Derivations & Refresh Decisions", () => {
  describe("deriveDisplayHandle", () => {
    it("derives official display handle from first submission author", () => {
      const submissions = [
        {
          id: 100,
          contestId: 2000,
          creationTimeSeconds: 1700000000,
          relativeTimeSeconds: 120,
          problem: { contestId: 2000, index: "A", name: "A", tags: [] },
          author: {
            contestId: 2000,
            members: [{ handle: "TourisT" }],
            participantType: "CONTESTANT",
            ghost: false,
          },
          programmingLanguage: "C++",
          verdict: "OK",
          testset: "TESTS",
          passedTestCount: 10,
          timeConsumedMillis: 50,
          memoryConsumedBytes: 1000,
        },
      ] as RawSubmission[];

      const display = deriveDisplayHandle(submissions, [], "tourist");
      expect(display).toBe("TourisT");
    });

    it("falls back to rating history handle when submissions are empty", () => {
      const ratingHistory: UserRatingChange[] = [
        {
          contestId: 1000,
          contestName: "Round 500",
          handle: "0004Arpit",
          rank: 120,
          ratingUpdateTimeSeconds: 1600000000,
          oldRating: 1500,
          newRating: 1620,
        },
      ];

      const display = deriveDisplayHandle([], ratingHistory, "0004arpit");
      expect(display).toBe("0004Arpit");
    });

    it("falls back to typed handle when both submissions and ratings are empty", () => {
      const display = deriveDisplayHandle([], [], "NewUser");
      expect(display).toBe("NewUser");
    });
  });

  describe("deriveRatings", () => {
    it("derives current rating and max rating from rating history", () => {
      const ratingHistory: UserRatingChange[] = [
        {
          contestId: 1001,
          contestName: "Round 1",
          handle: "tourist",
          rank: 1,
          ratingUpdateTimeSeconds: 1500000000,
          oldRating: 1500,
          newRating: 1750,
        },
        {
          contestId: 1002,
          contestName: "Round 2",
          handle: "tourist",
          rank: 1,
          ratingUpdateTimeSeconds: 1500100000,
          oldRating: 1750,
          newRating: 1950, // Peak
        },
        {
          contestId: 1003,
          contestName: "Round 3",
          handle: "tourist",
          rank: 5,
          ratingUpdateTimeSeconds: 1500200000,
          oldRating: 1950,
          newRating: 1910, // Current
        },
      ];

      const ratings = deriveRatings(ratingHistory);
      expect(ratings.rating).toBe(1910);
      expect(ratings.maxRating).toBe(1950);
    });

    it("returns null rating and maxRating for unrated user (empty history)", () => {
      const ratings = deriveRatings([]);
      expect(ratings.rating).toBeNull();
      expect(ratings.maxRating).toBeNull();
    });

    it("returns null for null/undefined rating history", () => {
      expect(deriveRatings(null)).toEqual({ rating: null, maxRating: null });
      expect(deriveRatings(undefined)).toEqual({ rating: null, maxRating: null });
    });
  });

  describe("shouldRefreshRating (6-hour rule)", () => {
    const now = 1000000000000;
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

    it("returns true when cached date is missing or invalid", () => {
      expect(shouldRefreshRating(null, now)).toBe(true);
      expect(shouldRefreshRating(undefined, now)).toBe(true);
      expect(shouldRefreshRating("invalid-date", now)).toBe(true);
    });

    it("returns false when rating was fetched less than 6 hours ago", () => {
      const fiveHoursAgo = now - 5 * 60 * 60 * 1000;
      expect(shouldRefreshRating(fiveHoursAgo, now)).toBe(false);
    });

    it("returns true when rating was fetched 6 or more hours ago", () => {
      const exactlySixHoursAgo = now - SIX_HOURS_MS;
      expect(shouldRefreshRating(exactlySixHoursAgo, now)).toBe(true);

      const sevenHoursAgo = now - 7 * 60 * 60 * 1000;
      expect(shouldRefreshRating(sevenHoursAgo, now)).toBe(true);
    });
  });
});

