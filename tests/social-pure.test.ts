import { describe, it, expect } from "vitest";
import {
  computeEarnedBadges,
  diffNewBadges,
  BADGE_DEFINITIONS,
  BadgeKind,
} from "../lib/social/badges";
import {
  rankLeaderboardEntries,
  filterOptInFriends,
  LeaderboardEntry,
} from "../lib/social/leaderboard";
import { buildWeeklyReport, SolvedProblemItem } from "../lib/social/weekly-report";
import { SheetDailySetState } from "../lib/sheets/streak";

describe("Subtask 2: Pure Social Logic Engine", () => {
  describe("Badge Milestones (computeEarnedBadges & diffNewBadges)", () => {
    it("evaluates milestone 7-day threshold (6 vs 7)", () => {
      const at6 = computeEarnedBadges(6);
      expect(at6).toEqual([]);

      const at7 = computeEarnedBadges(7);
      expect(at7.map((b) => b.kind)).toEqual(["streak_7"]);
      expect(at7[0].label).toBe("7-Day Streak");
      expect(at7[0].threshold).toBe(7);
    });

    it("evaluates milestone 30-day threshold (29 vs 30)", () => {
      const at29 = computeEarnedBadges(29);
      expect(at29.map((b) => b.kind)).toEqual(["streak_7"]);

      const at30 = computeEarnedBadges(30);
      expect(at30.map((b) => b.kind)).toEqual(["streak_7", "streak_30"]);
    });

    it("evaluates milestone 100-day threshold (99 vs 100)", () => {
      const at99 = computeEarnedBadges(99);
      expect(at99.map((b) => b.kind)).toEqual(["streak_7", "streak_30"]);

      const at100 = computeEarnedBadges(100);
      expect(at100.map((b) => b.kind)).toEqual(["streak_7", "streak_30", "streak_100"]);
    });

    it("evaluates milestone 365-day threshold (364 vs 365)", () => {
      const at364 = computeEarnedBadges(364);
      expect(at364.map((b) => b.kind)).toEqual(["streak_7", "streak_30", "streak_100"]);

      const at365 = computeEarnedBadges(365);
      expect(at365.map((b) => b.kind)).toEqual(["streak_7", "streak_30", "streak_100", "streak_365"]);
    });

    it("diffs newly earned badges against existing database records", () => {
      const earned = computeEarnedBadges(35); // streak_7 and streak_30
      const existing = [{ kind: "streak_7" }];

      const diff = diffNewBadges(earned, existing);
      expect(diff).toEqual(["streak_30"]);

      const allExisting = [{ kind: "streak_7" }, { kind: "streak_30" }];
      expect(diffNewBadges(earned, allExisting)).toEqual([]);
    });
  });

  describe("Leaderboard Ranking & Tie-Breaking (rankLeaderboardEntries)", () => {
    const mockEntries: LeaderboardEntry[] = [
      {
        userId: "user-1",
        handle: "charlie",
        displayName: "Charlie",
        isPublic: true,
        weeklySolves: 10,
        allTimeSolves: 50,
        currentStreak: 5,
        longestStreak: 10,
      },
      {
        userId: "user-2",
        handle: "alice",
        displayName: "Alice",
        isPublic: true,
        weeklySolves: 10,
        allTimeSolves: 40,
        currentStreak: 5,
        longestStreak: 12,
      },
      {
        userId: "user-3",
        handle: "bob",
        displayName: "Bob",
        isPublic: true,
        weeklySolves: 10,
        allTimeSolves: 60,
        currentStreak: 8,
        longestStreak: 15,
      },
      {
        userId: "user-4",
        handle: "david",
        displayName: "David",
        isPublic: true,
        weeklySolves: 15,
        allTimeSolves: 30,
        currentStreak: 2,
        longestStreak: 5,
      },
    ];

    it("sorts by weekly verified solves descending first", () => {
      const ranked = rankLeaderboardEntries(mockEntries, "weekly");
      expect(ranked[0].handle).toBe("david"); // 15 solves -> rank 1
      expect(ranked[0].rank).toBe(1);
    });

    it("tie-breaks by current streak descending when solves are identical", () => {
      const ranked = rankLeaderboardEntries(mockEntries, "weekly");
      // user-4 is 1st (15 solves)
      // user-3 (Bob) has 10 solves, streak 8
      // user-1 & user-2 have 10 solves, streak 5
      expect(ranked[1].handle).toBe("bob");
      expect(ranked[1].rank).toBe(2);
    });

    it("tie-breaks by handle ascending when solves and streaks are identical", () => {
      const ranked = rankLeaderboardEntries(mockEntries, "weekly");
      // Alice and Charlie both have 10 solves, streak 5
      // Alphabetical order: alice before charlie
      expect(ranked[2].handle).toBe("alice");
      expect(ranked[3].handle).toBe("charlie");
      // Tied solves & streak assign standard equal rank
      expect(ranked[2].rank).toBe(3);
      expect(ranked[3].rank).toBe(3);
    });

    it("ranks correctly by all-time solves metric", () => {
      const ranked = rankLeaderboardEntries(mockEntries, "all_time");
      // Bob: 60, Charlie: 50, Alice: 40, David: 30
      expect(ranked.map((e) => e.handle)).toEqual(["bob", "charlie", "alice", "david"]);
      expect(ranked.map((e) => e.rank)).toEqual([1, 2, 3, 4]);
    });
  });

  describe("Privacy & Opt-In Filtering (filterOptInFriends)", () => {
    const viewerId = "viewer-uuid";
    const entries: LeaderboardEntry[] = [
      {
        userId: viewerId,
        handle: "my_handle",
        displayName: "Me",
        isPublic: false, // Viewer is private
        weeklySolves: 5,
        allTimeSolves: 10,
        currentStreak: 3,
        longestStreak: 5,
      },
      {
        userId: "friend-public",
        handle: "public_friend",
        displayName: "Public Friend",
        isPublic: true,
        weeklySolves: 8,
        allTimeSolves: 20,
        currentStreak: 4,
        longestStreak: 7,
        isAcceptedFriend: true,
      },
      {
        userId: "friend-private",
        handle: "private_friend",
        displayName: "Private Friend",
        isPublic: false,
        weeklySolves: 12,
        allTimeSolves: 30,
        currentStreak: 10,
        longestStreak: 15,
        isAcceptedFriend: true,
      },
      {
        userId: "pending-friend",
        handle: "pending_guy",
        displayName: "Pending Guy",
        isPublic: true,
        weeklySolves: 7,
        allTimeSolves: 15,
        currentStreak: 2,
        longestStreak: 4,
        isAcceptedFriend: false, // Friendship not accepted yet
      },
    ];

    it("always keeps the viewer even if viewer is private", () => {
      const filtered = filterOptInFriends(entries, viewerId);
      expect(filtered.some((e) => e.userId === viewerId)).toBe(true);
    });

    it("excludes friends who have not opted in (isPublic === false)", () => {
      const filtered = filterOptInFriends(entries, viewerId);
      expect(filtered.some((e) => e.userId === "friend-private")).toBe(false);
    });

    it("excludes friendships that are not accepted", () => {
      const filtered = filterOptInFriends(entries, viewerId);
      expect(filtered.some((e) => e.userId === "pending-friend")).toBe(false);
    });

    it("includes accepted public friends", () => {
      const filtered = filterOptInFriends(entries, viewerId);
      expect(filtered.some((e) => e.userId === "friend-public")).toBe(true);
      expect(filtered.length).toBe(2); // Viewer + Public Friend
    });
  });

  describe("Weekly Report Aggregator (buildWeeklyReport)", () => {
    const fixedNow = "2026-11-24T12:00:00Z";
    const timezone = "UTC";

    it("handles zero solves gracefully", () => {
      const report = buildWeeklyReport([], [], fixedNow, timezone);
      expect(report.weeklySolves).toBe(0);
      expect(report.completeDays).toBe(0);
      expect(report.activeStreak).toBe(0);
      expect(report.toughestProblem).toBeNull();
      expect(report.topTags).toEqual([]);
      expect(report.endDate).toBe("2026-11-24");
      expect(report.startDate).toBe("2026-11-18");
    });

    it("computes complete days and active streak accurately", () => {
      const dailySets: SheetDailySetState[] = [
        {
          set_date: "2026-11-24",
          items: [{ position: 0, problem_id: "cf:1:A", canonical_id: "cf:1:A", solved_at: "2026-11-24T08:00:00Z" }],
        },
        {
          set_date: "2026-11-23",
          items: [{ position: 0, problem_id: "cf:1:B", canonical_id: "cf:1:B", solved_at: "2026-11-23T08:00:00Z" }],
        },
        {
          set_date: "2026-11-22",
          items: [{ position: 0, problem_id: "cf:1:C", canonical_id: "cf:1:C", solved_at: "2026-11-22T08:00:00Z" }],
        },
        // Incomplete set on Nov 21
        {
          set_date: "2026-11-21",
          items: [{ position: 0, problem_id: "cf:1:D", canonical_id: "cf:1:D", solved_at: null }],
        },
      ];

      const report = buildWeeklyReport(dailySets, [], fixedNow, timezone);
      expect(report.completeDays).toBe(3);
      expect(report.activeStreak).toBe(3);
    });

    it("identifies toughest problem and aggregates top tags", () => {
      const items: SolvedProblemItem[] = [
        {
          problem_id: "cf:1900:A",
          name: "Cover in Water",
          rating: 800,
          tags: ["implementation", "math"],
          solved_at: "2026-11-24T09:00:00Z",
        },
        {
          problem_id: "cf:1900:B",
          name: "Laura and Operations",
          rating: 1100,
          tags: ["math", "greedy"],
          solved_at: "2026-11-23T09:00:00Z",
        },
        {
          problem_id: "cf:1900:C",
          name: "Anji's Binary Tree",
          rating: 1200,
          tags: ["trees", "dfs and similar", "math"],
          solved_at: "2026-11-22T09:00:00Z",
        },
        // Solved 10 days ago (outside 7-day window)
        {
          problem_id: "cf:1800:E",
          name: "Old Super Hard Problem",
          rating: 2400,
          tags: ["dp"],
          solved_at: "2026-11-10T09:00:00Z",
        },
      ];

      const report = buildWeeklyReport([], items, fixedNow, timezone);
      expect(report.weeklySolves).toBe(3);
      expect(report.toughestProblem).toEqual({
        id: "cf:1900:C",
        name: "Anji's Binary Tree",
        rating: 1200,
        url: "https://codeforces.com/contest/1900/problem/C",
      });

      // Tags: math (3), greedy (1), implementation (1), trees (1), dfs and similar (1)
      expect(report.topTags[0]).toEqual({ tag: "math", count: 3 });
      expect(report.topTags.length).toBe(5);
    });

    it("handles unrated problems without crashing", () => {
      const items: SolvedProblemItem[] = [
        {
          problem_id: "cf:1900:X",
          name: "Unrated Fun Problem",
          rating: null,
          tags: ["special"],
          solved_at: "2026-11-24T09:00:00Z",
        },
      ];

      const report = buildWeeklyReport([], items, fixedNow, timezone);
      expect(report.weeklySolves).toBe(1);
      expect(report.toughestProblem).toBeNull();
      expect(report.topTags).toEqual([{ tag: "special", count: 1 }]);
    });

    it("correctly partitions dates across DST and timezones", () => {
      // 2026-11-24 02:00:00 UTC is:
      // - 2026-11-23 21:00:00 in America/New_York (EST, UTC-5)
      // - 2026-11-24 07:30:00 in Asia/Kolkata (IST, UTC+5:30)
      const dateStr = "2026-11-24T02:00:00Z";

      const reportNY = buildWeeklyReport([], [], dateStr, "America/New_York");
      expect(reportNY.endDate).toBe("2026-11-23");

      const reportKolkata = buildWeeklyReport([], [], dateStr, "Asia/Kolkata");
      expect(reportKolkata.endDate).toBe("2026-11-24");
    });
  });
});
