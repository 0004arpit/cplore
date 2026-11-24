"use client";

import React, { useState } from "react";
import { BADGE_DEFINITIONS, BADGE_ORDER, EarnedBadge } from "@/lib/social/badges";
import { LeaderboardEntry } from "@/lib/social/leaderboard";
import { WeeklyReportSummary } from "@/lib/social/weekly-report";
import { FriendsListResponse, FriendSummary } from "@/lib/social/service";

interface SocialOverviewData {
  report: WeeklyReportSummary;
  badges: EarnedBadge[];
  profile: {
    displayName: string | null;
    timezone: string;
    isPublic: boolean;
  };
  linkedHandle: string | null;
}

interface SocialClientProps {
  userId: string;
  initialOverview: SocialOverviewData;
  initialLeaderboardWeekly: LeaderboardEntry[];
  initialLeaderboardAllTime: LeaderboardEntry[];
  initialFriends: FriendsListResponse;
}

export function SocialClient({
  userId,
  initialOverview,
  initialLeaderboardWeekly,
  initialLeaderboardAllTime,
  initialFriends,
}: SocialClientProps) {
  // Privacy state
  const [isPublic, setIsPublic] = useState(initialOverview.profile.isPublic);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);

  // Leaderboard state
  const [leaderboardMetric, setLeaderboardMetric] = useState<"weekly" | "all_time">("weekly");
  const [leaderboardWeekly, setLeaderboardWeekly] = useState(initialLeaderboardWeekly);
  const [leaderboardAllTime, setLeaderboardAllTime] = useState(initialLeaderboardAllTime);

  // Friends state
  const [friends, setFriends] = useState(initialFriends);
  const [friendHandleInput, setFriendHandleInput] = useState("");
  const [friendActionLoading, setFriendActionLoading] = useState(false);
  const [friendActionMsg, setFriendActionMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Active overview data
  const overview = initialOverview;
  const earnedBadgeMap = new Map(overview.badges.map((b) => [b.kind, b]));

  // Toggle privacy switch
  const handleTogglePrivacy = async () => {
    setPrivacySaving(true);
    setPrivacyNotice(null);
    const targetState = !isPublic;

    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_public: targetState }),
      });

      if (res.ok) {
        setIsPublic(targetState);
        setPrivacyNotice(
          targetState
            ? "Your profile is now public. You appear on friends' leaderboards."
            : "Your profile is now private. You are hidden from friends' leaderboards."
        );
        // Refresh leaderboard to reflect change
        refreshLeaderboard();
      } else {
        const data = await res.json().catch(() => null);
        setPrivacyNotice(data?.error || "Failed to update privacy settings.");
      }
    } catch {
      setPrivacyNotice("Network error updating privacy settings.");
    } finally {
      setPrivacySaving(false);
    }
  };

  const refreshLeaderboard = async () => {
    try {
      const res = await fetch("/api/social/leaderboard");
      if (res.ok) {
        const data = await res.json();
        if (data.weekly) setLeaderboardWeekly(data.weekly);
        if (data.allTime) setLeaderboardAllTime(data.allTime);
      }
    } catch {
      // silent refresh fallback
    }
  };

  const refreshFriends = async () => {
    try {
      const res = await fetch("/api/social/friends");
      if (res.ok) {
        const data = await res.json();
        setFriends(data);
      }
    } catch {
      // silent refresh fallback
    }
  };

  // Add friend
  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const handle = friendHandleInput.trim();
    if (!handle) return;

    setFriendActionLoading(true);
    setFriendActionMsg(null);

    try {
      const res = await fetch("/api/social/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setFriendActionMsg({ type: "success", text: `Friend request sent to ${handle}!` });
        setFriendHandleInput("");
        await refreshFriends();
      } else {
        setFriendActionMsg({
          type: "error",
          text: data?.error || "Failed to send friend request.",
        });
      }
    } catch {
      setFriendActionMsg({ type: "error", text: "Network error sending friend request." });
    } finally {
      setFriendActionLoading(false);
    }
  };

  // Respond to friend request (accept / decline)
  const handleRespond = async (senderUserId: string, action: "accept" | "decline") => {
    try {
      const res = await fetch(`/api/social/friends/${senderUserId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });

      if (res.ok) {
        await Promise.all([refreshFriends(), refreshLeaderboard()]);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data?.error || `Failed to ${action} request.`);
      }
    } catch {
      alert(`Network error while trying to ${action} request.`);
    }
  };

  // Remove friend or cancel request
  const handleRemoveFriend = async (targetUserId: string) => {
    if (!confirm("Are you sure you want to remove this friendship / request?")) {
      return;
    }

    try {
      const res = await fetch(`/api/social/friends/${targetUserId}`, {
        method: "DELETE",
      });

      if (res.ok) {
        await Promise.all([refreshFriends(), refreshLeaderboard()]);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data?.error || "Failed to remove friendship.");
      }
    } catch {
      alert("Network error removing friendship.");
    }
  };

  const activeLeaderboard =
    leaderboardMetric === "weekly" ? leaderboardWeekly : leaderboardAllTime;

  return (
    <div className="space-y-8">
      {/* Title & Privacy Strip */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-[var(--text)]">Social & Community</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                Phase 8
              </span>
            </div>
            <p className="text-sm text-[var(--muted)] mt-1">
              Connect with fellow competitive programmers, track milestone streak badges, and
              compare server-verified practice sets.
            </p>
          </div>

          {/* Opt-In Privacy Switch */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-[var(--background)] border border-[var(--border)] rounded-lg p-3">
            <div className="text-xs">
              <span className="font-semibold block text-[var(--text)]">
                Opt-in Leaderboard Sharing
              </span>
              <span className="text-[var(--muted)]">
                {isPublic ? "Public to accepted friends" : "Private (only visible to yourself)"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleTogglePrivacy}
              disabled={privacySaving}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                isPublic
                  ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                  : "bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {privacySaving ? "Saving..." : isPublic ? "Public: Active" : "Private: Opt In"}
            </button>
          </div>
        </div>

        {privacyNotice && (
          <div className="mt-3 text-xs px-3 py-2 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20">
            {privacyNotice}
          </div>
        )}
      </div>

      {/* Grid: Weekly Report & Streak Badges */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weekly Report Card */}
        <div className="lg:col-span-1 bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 mb-4">
              <h2 className="font-semibold text-base text-[var(--text)] flex items-center gap-2">
                <span>📊</span> Weekly Practice Report
              </h2>
              <span className="text-xs text-[var(--muted)] font-mono">
                {overview.report.startDate} to {overview.report.endDate}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="bg-[var(--background)] border border-[var(--border)] rounded-lg p-3 text-center">
                <span className="text-xs text-[var(--muted)] block">7-Day Solves</span>
                <span className="text-2xl font-bold text-[var(--accent)]">
                  {overview.report.weeklySolves}
                </span>
              </div>
              <div className="bg-[var(--background)] border border-[var(--border)] rounded-lg p-3 text-center">
                <span className="text-xs text-[var(--muted)] block">Complete Days</span>
                <span className="text-2xl font-bold text-[var(--text)]">
                  {overview.report.completeDays} / 7
                </span>
              </div>
              <div className="bg-[var(--background)] border border-[var(--border)] rounded-lg p-3 text-center">
                <span className="text-xs text-[var(--muted)] block">Active Streak</span>
                <span className="text-2xl font-bold text-[var(--text)]">
                  {overview.report.activeStreak} d
                </span>
              </div>
              <div className="bg-[var(--background)] border border-[var(--border)] rounded-lg p-3 text-center">
                <span className="text-xs text-[var(--muted)] block">Longest Streak</span>
                <span className="text-2xl font-bold text-[var(--text)]">
                  {overview.report.longestStreak} d
                </span>
              </div>
            </div>

            {/* Toughest Problem Solved */}
            <div className="mb-4 bg-[var(--background)] border border-[var(--border)] rounded-lg p-3">
              <span className="text-xs text-[var(--muted)] block mb-1">Toughest Solved (7d)</span>
              {overview.report.toughestProblem ? (
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={overview.report.toughestProblem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[var(--accent)] hover:underline truncate"
                  >
                    {overview.report.toughestProblem.name}
                  </a>
                  <span className="text-xs px-2 py-0.5 rounded font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                    ★ {overview.report.toughestProblem.rating}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-[var(--muted)] italic">
                  No rated problems solved in the last 7 days.
                </span>
              )}
            </div>

            {/* Top Practiced Tags */}
            <div>
              <span className="text-xs text-[var(--muted)] block mb-1.5">Top Practiced Topics</span>
              {overview.report.topTags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {overview.report.topTags.map((t) => (
                    <span
                      key={t.tag}
                      className="text-xs px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]"
                    >
                      {t.tag} <strong className="text-[var(--text)]">({t.count})</strong>
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-[var(--muted)] italic">No tag activity recorded.</span>
              )}
            </div>
          </div>
        </div>

        {/* Streak Badges Showcase */}
        <div className="lg:col-span-2 bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 mb-4">
              <h2 className="font-semibold text-base text-[var(--text)] flex items-center gap-2">
                <span>🏅</span> Streak Milestones & Badges
              </h2>
              <span className="text-xs text-[var(--muted)]">
                Longest Streak: <strong className="text-[var(--text)]">{overview.report.longestStreak} days</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {BADGE_ORDER.map((kind) => {
                const def = BADGE_DEFINITIONS[kind];
                const earned = earnedBadgeMap.get(kind);
                const progressPct = Math.min(
                  100,
                  Math.round((overview.report.longestStreak / def.threshold) * 100)
                );

                return (
                  <div
                    key={kind}
                    className={`rounded-xl p-4 border transition-all ${
                      earned
                        ? "bg-[var(--accent)]/5 border-[var(--accent)] shadow-xs"
                        : "bg-[var(--background)] border-[var(--border)] opacity-75"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2.5">
                        <span className={`text-2xl ${earned ? "" : "grayscale"}`}>{def.icon}</span>
                        <div>
                          <h3 className="font-bold text-sm text-[var(--text)]">{def.label}</h3>
                          <span className="text-xs text-[var(--muted)]">
                            {def.threshold} consecutive days
                          </span>
                        </div>
                      </div>
                      {earned ? (
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent)] text-white">
                          Earned
                        </span>
                      ) : (
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[var(--border)] text-[var(--muted)]">
                          Locked
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[var(--muted)] mb-3">{def.description}</p>

                    {/* Progress indicator for locked badges */}
                    {!earned && (
                      <div className="w-full">
                        <div className="flex justify-between text-[11px] text-[var(--muted)] mb-1">
                          <span>Progress</span>
                          <span>
                            {overview.report.longestStreak} / {def.threshold} days ({progressPct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[var(--border)] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-[var(--muted)] mt-4 text-center sm:text-left">
            Milestone badges sync automatically whenever you visit your social dashboard.
          </p>
        </div>
      </div>

      {/* Leaderboard Section */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border)] pb-4 mb-4">
          <div>
            <h2 className="font-bold text-lg text-[var(--text)] flex items-center gap-2">
              <span>🏆</span> Verified Solves Leaderboard
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Includes yourself and accepted friends who have opted in. Only server-verified solves
              are counted.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-[var(--background)] border border-[var(--border)] rounded-lg p-1">
            <button
              type="button"
              onClick={() => setLeaderboardMetric("weekly")}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                leaderboardMetric === "weekly"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardMetric("all_time")}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                leaderboardMetric === "all_time"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              All Time
            </button>
          </div>
        </div>

        {activeLeaderboard.length === 0 ? (
          <div className="py-8 text-center text-sm text-[var(--muted)]">
            No active leaderboard participants yet. Add friends below to start comparing practice sets!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)] font-semibold uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-16">Rank</th>
                  <th className="py-2.5 px-3">Member</th>
                  <th className="py-2.5 px-3 text-right">
                    {leaderboardMetric === "weekly" ? "7d Solves" : "All-Time Solves"}
                  </th>
                  <th className="py-2.5 px-3 text-right">Current Streak</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {activeLeaderboard.map((entry) => {
                  const isViewer = entry.userId === userId;
                  const displayHandle = entry.handle || entry.displayName || "Unknown";

                  return (
                    <tr
                      key={entry.userId}
                      className={`hover:bg-[var(--background)] transition-colors ${
                        isViewer ? "bg-[var(--accent)]/10 font-medium" : ""
                      }`}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-xs text-[var(--muted)]">
                        {entry.rank === 1 ? (
                          <span className="text-amber-500 font-bold">🥇 1</span>
                        ) : entry.rank === 2 ? (
                          <span className="text-slate-400 font-bold">🥈 2</span>
                        ) : entry.rank === 3 ? (
                          <span className="text-amber-700 font-bold">🥉 3</span>
                        ) : (
                          `#${entry.rank}`
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {entry.handle ? (
                            <a
                              href={`/cf/${encodeURIComponent(entry.handle)}`}
                              className="font-semibold text-[var(--accent)] hover:underline"
                            >
                              {entry.handle}
                            </a>
                          ) : (
                            <span className="font-semibold text-[var(--text)]">{displayHandle}</span>
                          )}
                          {isViewer && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-[var(--accent)] text-white">
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[var(--text)]">
                        {leaderboardMetric === "weekly" ? entry.weeklySolves : entry.allTimeSolves}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--muted)]">
                          <span>🔥</span> {entry.currentStreak}d
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {entry.isPublic ? (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium border border-emerald-500/20">
                            Public
                          </span>
                        ) : (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium border border-amber-500/20">
                            Private
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Friends Manager Section */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 sm:p-6 shadow-xs">
        <div className="border-b border-[var(--border)] pb-4 mb-6">
          <h2 className="font-bold text-lg text-[var(--text)] flex items-center gap-2">
            <span>👥</span> Friends & Connection Requests
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Add friends using their verified Codeforces handle. Friend requests can only be sent to
            users who have opted in to public sharing.
          </p>
        </div>

        {/* Add Friend Form */}
        <form onSubmit={handleAddFriend} className="mb-6 max-w-md flex items-center gap-2">
          <input
            type="text"
            value={friendHandleInput}
            onChange={(e) => setFriendHandleInput(e.target.value)}
            placeholder="Codeforces handle (e.g. tourist)"
            className="flex-1 px-3 py-2 text-xs rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--text)] focus:outline-hidden focus:border-[var(--accent)]"
            disabled={friendActionLoading}
          />
          <button
            type="submit"
            disabled={friendActionLoading || !friendHandleInput.trim()}
            className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {friendActionLoading ? "Sending..." : "Send Request"}
          </button>
        </form>

        {friendActionMsg && (
          <div
            className={`mb-6 text-xs px-3 py-2 rounded-md ${
              friendActionMsg.type === "success"
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
            }`}
          >
            {friendActionMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Incoming Requests */}
          <div className="bg-[var(--background)] border border-[var(--border)] rounded-xl p-4">
            <h3 className="font-semibold text-sm text-[var(--text)] mb-3 flex items-center gap-2">
              <span>📩</span> Incoming Requests ({friends.incoming.length})
            </h3>
            {friends.incoming.length === 0 ? (
              <p className="text-xs text-[var(--muted)] italic">No incoming requests.</p>
            ) : (
              <div className="space-y-2">
                {friends.incoming.map((req) => (
                  <div
                    key={req.userId}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <div>
                      <span className="font-semibold text-xs block text-[var(--text)]">
                        {req.handle || req.displayName || "Unknown User"}
                      </span>
                      <span className="text-[11px] text-[var(--muted)]">
                        Sent {new Date(req.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRespond(req.userId, "accept")}
                        className="px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespond(req.userId, "decline")}
                        className="px-2.5 py-1 text-xs font-medium rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outgoing Requests */}
          <div className="bg-[var(--background)] border border-[var(--border)] rounded-xl p-4">
            <h3 className="font-semibold text-sm text-[var(--text)] mb-3 flex items-center gap-2">
              <span>📤</span> Outgoing Requests ({friends.outgoing.length})
            </h3>
            {friends.outgoing.length === 0 ? (
              <p className="text-xs text-[var(--muted)] italic">No pending requests sent.</p>
            ) : (
              <div className="space-y-2">
                {friends.outgoing.map((req) => (
                  <div
                    key={req.userId}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <div>
                      <span className="font-semibold text-xs block text-[var(--text)]">
                        {req.handle || req.displayName || "Unknown User"}
                      </span>
                      <span className="text-[11px] text-[var(--muted)]">Pending approval</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFriend(req.userId)}
                      className="px-2 py-1 text-xs font-medium rounded text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Accepted Friends List */}
        <div className="mt-6 pt-6 border-t border-[var(--border)]">
          <h3 className="font-semibold text-sm text-[var(--text)] mb-3 flex items-center gap-2">
            <span>🤝</span> Accepted Friends ({friends.accepted.length})
          </h3>
          {friends.accepted.length === 0 ? (
            <p className="text-xs text-[var(--muted)] italic">No friends connected yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {friends.accepted.map((friend) => (
                <div
                  key={friend.userId}
                  className="flex items-center justify-between p-3 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                >
                  <div className="truncate">
                    {friend.handle ? (
                      <a
                        href={`/cf/${encodeURIComponent(friend.handle)}`}
                        className="font-semibold text-xs text-[var(--accent)] hover:underline block truncate"
                      >
                        {friend.handle}
                      </a>
                    ) : (
                      <span className="font-semibold text-xs text-[var(--text)] block truncate">
                        {friend.displayName || "Anonymous"}
                      </span>
                    )}
                    <span className="text-[10px] text-[var(--muted)]">
                      {friend.isPublic ? "Opted In" : "Private"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveFriend(friend.userId)}
                    className="text-xs text-red-500 hover:text-red-700 ml-2 font-medium cursor-pointer"
                    title="Remove friend"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
