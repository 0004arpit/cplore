"use client";

import React, { useState, useEffect, useMemo } from "react";
import { NormalizedContest, Division } from "@/lib/providers/types";
import {
  CalendarTimeFilter,
  DIVISION_LABELS,
  filterUpcomingContests,
  getTodayContests,
  formatDuration,
  formatCountdown,
  buildGoogleCalendarUrl,
  getLocalDateString,
} from "@/lib/calendar/filter";
import { generateSingleContestIcs, downloadIcsFile } from "@/lib/calendar/ics";
import { ThemeToggle } from "./ThemeToggle";

export interface CalendarClientProps {
  initialContests: NormalizedContest[];
}

export function CalendarClient({ initialContests }: CalendarClientProps) {
  // Client mounting & timezone detection
  const [mounted, setMounted] = useState(false);
  const [timeZone, setTimeZone] = useState("UTC");
  const [currentTime, setCurrentTime] = useState(() => new Date());

  // Filters state
  const [timeFilter, setTimeFilter] = useState<CalendarTimeFilter>("all");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [selectedDivisions, setSelectedDivisions] = useState<Division[]>([]);
  const [copiedFeed, setCopiedFeed] = useState(false);

  // Initialize from client environment & URL search params on mount
  useEffect(() => {
    setMounted(true);
    try {
      const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (localTz) setTimeZone(localTz);
    } catch {
      // Fallback stays UTC
    }

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const rangeParam = params.get("range") as CalendarTimeFilter | null;
      if (rangeParam && ["all", "today", "next7", "month", "custom"].includes(rangeParam)) {
        setTimeFilter(rangeParam);
      }
      const fromParam = params.get("from");
      if (fromParam) setFromDate(fromParam);
      const toParam = params.get("to");
      if (toParam) setToDate(toParam);

      const divParam = params.get("div");
      if (divParam) {
        const divs = divParam.split(",").filter((d) => d in DIVISION_LABELS) as Division[];
        if (divs.length > 0) setSelectedDivisions(divs);
      }
    }
  }, []);

  // Sync state to URL with history.replaceState
  useEffect(() => {
    if (!mounted || typeof window === "undefined") return;

    const params = new URLSearchParams();
    if (timeFilter !== "all") params.set("range", timeFilter);
    if (timeFilter === "custom") {
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
    }
    if (selectedDivisions.length > 0) {
      params.set("div", selectedDivisions.join(","));
    }

    const qs = params.toString();
    const newUrl = qs ? `/contests?${qs}` : "/contests";
    window.history.replaceState(null, "", newUrl);
  }, [timeFilter, fromDate, toDate, selectedDivisions, mounted]);

  // Live countdown update interval (every 60s)
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Today contests for the Today Strip
  const todayContests = useMemo(() => {
    return getTodayContests(initialContests, currentTime, timeZone);
  }, [initialContests, currentTime, timeZone]);

  // Filtered upcoming contests
  const filteredContests = useMemo(() => {
    return filterUpcomingContests(initialContests, {
      timeFilter,
      from: fromDate || null,
      to: toDate || null,
      divisions: selectedDivisions.length > 0 ? selectedDivisions : undefined,
      now: currentTime,
      timeZone,
    });
  }, [initialContests, timeFilter, fromDate, toDate, selectedDivisions, currentTime, timeZone]);

  const toggleDivision = (div: Division) => {
    setSelectedDivisions((prev) =>
      prev.includes(div) ? prev.filter((d) => d !== div) : [...prev, div]
    );
  };

  const handleDownloadSingleIcs = (contest: NormalizedContest) => {
    const icsContent = generateSingleContestIcs(contest);
    const numericId = contest.id.replace(/^cf:/, "");
    downloadIcsFile(icsContent, `cf-${numericId}.ics`);
  };

  const feedUrl = useMemo(() => {
    if (typeof window === "undefined") return "/api/ics/all.ics";
    const origin = window.location.origin;
    const typesQuery = selectedDivisions.length > 0 ? `?types=${selectedDivisions.join(",")}` : "";
    return `${origin}/api/ics/all.ics${typesQuery}`;
  }, [selectedDivisions]);

  const handleCopyFeed = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopiedFeed(true);
      setTimeout(() => setCopiedFeed(false), 2000);
    } catch {
      // Fallback
    }
  };

  const formatContestLocalDate = (isoDate: string) => {
    if (!mounted) {
      return isoDate.replace("T", " ").slice(0, 16) + " UTC";
    }
    try {
      const d = new Date(isoDate);
      return new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(d);
    } catch {
      return isoDate;
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      {/* Top Navbar */}
      <header className="w-full bg-[var(--surface)] border-b border-[var(--border)] py-4 px-6 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <a href="/" className="text-xl font-bold tracking-tight text-[var(--accent)] hover:opacity-90">
              CpLore
            </a>
            <nav className="flex items-center gap-4 text-sm font-medium">
              <a href="/" className="text-[var(--muted)] hover:text-[var(--text)] transition-colors">
                Analyzer
              </a>
              <span className="text-[var(--accent)] font-semibold border-b-2 border-[var(--accent)] pb-0.5">
                Contests Calendar
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-block text-xs text-[var(--muted)]">
              Timezone: <strong className="text-[var(--text)] font-mono">{mounted ? timeZone : "Detecting..."}</strong>
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-6 space-y-6">
        {/* Title Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-[var(--text)] tracking-tight">
              Upcoming Codeforces Contests
            </h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              Live schedule, division badges, Google Calendar sync, and public subscribable .ics feed.
            </p>
          </div>
        </div>

        {/* 1. Today Strip Banner */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 md:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-green)] animate-pulse" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text)]">
                Today&apos;s Contests
              </h2>
            </div>
            <span className="text-xs text-[var(--muted)]">
              {mounted ? getLocalDateString(currentTime, timeZone) : "Today"}
            </span>
          </div>

          {todayContests.length === 0 ? (
            <div className="py-4 text-center text-sm text-[var(--muted)] bg-[var(--background)] rounded-lg border border-dashed border-[var(--border)]">
              No Codeforces contests scheduled for today. Check upcoming rounds below.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {todayContests.map((c) => {
                const startMs = new Date(c.start_time!).getTime();
                const gCalUrl = buildGoogleCalendarUrl(c);

                return (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-lg bg-[var(--background)] border border-[var(--accent)] flex flex-col justify-between gap-3 shadow-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-sm text-[var(--text)] hover:text-[var(--accent)] transition-colors line-clamp-1"
                        >
                          {c.name}
                        </a>
                        <span className="shrink-0 text-[10px] px-2 py-0.5 rounded font-semibold bg-[var(--accent)] text-white">
                          {c.division ? DIVISION_LABELS[c.division] || c.division : "General"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-[var(--muted)]">
                        <span>
                          Starts: <strong className="text-[var(--text)]">{formatContestLocalDate(c.start_time!)}</strong>
                        </span>
                        <span>
                          Duration: <strong className="text-[var(--text)]">{formatDuration(c.duration_seconds)}</strong>
                        </span>
                        <span className="text-[var(--status-green)] font-semibold">
                          {formatCountdown(startMs, currentTime.getTime())}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)] text-xs">
                      <a
                        href={gCalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] transition-colors"
                      >
                        + Google Calendar
                      </a>
                      <button
                        onClick={() => handleDownloadSingleIcs(c)}
                        className="px-2.5 py-1 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] transition-colors"
                      >
                        .ics Download
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Controls & Filters Bar */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 md:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Time Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 bg-[var(--background)] p-1 rounded-lg border border-[var(--border)] text-xs font-medium">
              <button
                onClick={() => setTimeFilter("all")}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  timeFilter === "all"
                    ? "bg-[var(--accent)] text-white font-semibold"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                All Upcoming
              </button>
              <button
                onClick={() => setTimeFilter("today")}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  timeFilter === "today"
                    ? "bg-[var(--accent)] text-white font-semibold"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                Today ({todayContests.length})
              </button>
              <button
                onClick={() => setTimeFilter("next7")}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  timeFilter === "next7"
                    ? "bg-[var(--accent)] text-white font-semibold"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                Next 7 Days
              </button>
              <button
                onClick={() => setTimeFilter("month")}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  timeFilter === "month"
                    ? "bg-[var(--accent)] text-white font-semibold"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                This Month
              </button>
              <button
                onClick={() => setTimeFilter("custom")}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  timeFilter === "custom"
                    ? "bg-[var(--accent)] text-white font-semibold"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                Custom Range
              </button>
            </div>

            {/* Total Results Badge */}
            <span className="text-xs text-[var(--muted)] font-medium">
              Showing <strong className="text-[var(--text)]">{filteredContests.length}</strong> contests
            </span>
          </div>

          {/* Custom Date Range Pickers (shown when custom is selected) */}
          {timeFilter === "custom" && (
            <div className="flex flex-wrap items-center gap-3 p-3 bg-[var(--background)] rounded-lg border border-[var(--border)] text-xs">
              <label className="flex items-center gap-2">
                <span className="text-[var(--muted)] font-medium">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded px-2.5 py-1 text-[var(--text)] focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-2">
                <span className="text-[var(--muted)] font-medium">To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded px-2.5 py-1 text-[var(--text)] focus:outline-none"
                />
              </label>

              {(fromDate || toDate) && (
                <button
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                  }}
                  className="text-xs text-[var(--accent)] hover:underline ml-auto"
                >
                  Clear dates
                </button>
              )}
            </div>
          )}

          {/* Division Filter Pills */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                Filter by Division
              </span>
              {selectedDivisions.length > 0 && (
                <button
                  onClick={() => setSelectedDivisions([])}
                  className="text-xs text-[var(--accent)] hover:underline"
                >
                  Reset divisions
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {((Object.keys(DIVISION_LABELS) as unknown) as Division[]).map((div) => {
                const isSelected = selectedDivisions.includes(div);
                return (
                  <button
                    key={div}
                    onClick={() => toggleDivision(div)}
                    className={`px-2.5 py-1 rounded text-xs transition-colors border ${
                      isSelected
                        ? "bg-[var(--accent)] text-white border-[var(--accent)] font-semibold"
                        : "bg-[var(--background)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]"
                    }`}
                  >
                    {DIVISION_LABELS[div] || div}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. Contests Table / List */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-hidden shadow-sm">
          {filteredContests.length === 0 ? (
            <div className="p-12 text-center text-sm text-[var(--muted)]">
              No upcoming Codeforces contests match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--background)] text-[var(--muted)] uppercase tracking-wider font-semibold">
                    <th className="py-3 px-4">Contest</th>
                    <th className="py-3 px-4">Division</th>
                    <th className="py-3 px-4">Start Time ({mounted ? timeZone : "Local"})</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Countdown</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredContests.map((c) => {
                    const startMs = new Date(c.start_time!).getTime();
                    const gCalUrl = buildGoogleCalendarUrl(c);

                    return (
                      <tr key={c.id} className="hover:bg-[var(--background)] transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-[var(--text)] max-w-xs md:max-w-md">
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:text-[var(--accent)] transition-colors"
                          >
                            {c.name}
                          </a>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--background)] border border-[var(--border)] text-[var(--text)]">
                            {c.division ? DIVISION_LABELS[c.division] || c.division : "General"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[var(--text)] whitespace-nowrap" title={`UTC: ${c.start_time}`}>
                          {formatContestLocalDate(c.start_time!)}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--muted)] font-mono whitespace-nowrap">
                          {formatDuration(c.duration_seconds)}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[var(--status-green)] whitespace-nowrap">
                          {formatCountdown(startMs, currentTime.getTime())}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <a
                              href={gCalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] text-[11px] transition-colors"
                              title="Add to Google Calendar"
                            >
                              + Google
                            </a>
                            <button
                              onClick={() => handleDownloadSingleIcs(c)}
                              className="px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] text-[11px] transition-colors"
                              title="Download .ics file"
                            >
                              .ics
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 4. Subscribe to Calendar Feed Panel */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">Subscribe to Public iCalendar (.ics) Feed</h3>
              <p className="text-xs text-[var(--muted)]">
                Add this feed URL to Google Calendar, Apple Calendar, or Outlook to keep all Codeforces rounds in your schedule.
              </p>
            </div>
            <span className="text-xs px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]">
              Refreshes every 15m
            </span>
          </div>

          <div className="flex items-center gap-2 bg-[var(--background)] border border-[var(--border)] rounded-lg p-2">
            <input
              type="text"
              readOnly
              value={feedUrl}
              className="bg-transparent text-xs font-mono text-[var(--text)] flex-1 focus:outline-none"
            />
            <button
              onClick={handleCopyFeed}
              className={`px-3 py-1 rounded text-xs font-semibold transition-colors shrink-0 ${
                copiedFeed
                  ? "bg-[var(--status-green)] text-white"
                  : "bg-[var(--accent)] text-white hover:opacity-90"
              }`}
            >
              {copiedFeed ? "Copied!" : "Copy Feed URL"}
            </button>
          </div>

          <p className="text-[11px] text-[var(--muted)] italic">
            * Google Calendar refreshes subscribed feeds every few hours (great for planning). For real-time reminders, turn on Telegram alerts in Settings.
          </p>
        </section>
      </main>
    </div>
  );
}
