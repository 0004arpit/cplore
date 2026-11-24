"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { StreakHeatmap } from "./StreakHeatmap";
import { StreakStats, SheetDailySetState } from "@/lib/sheets/streak";

interface DailyItem {
  id: number;
  position: number;
  problem_id: string;
  canonical_id: string;
  solved_at: string | null;
  note: string | null;
}

interface DailySet {
  id: number;
  sheet_id: number;
  set_date: string;
  tz: string;
  swaps_used: number;
  loosened: string[];
  short_by: number;
  last_checked_at: string | null;
}

interface Sheet {
  id: number;
  name: string;
  problems_per_day: number;
  filters: any;
}

interface SheetDetailClientProps {
  sheet: Sheet;
  initialSet: DailySet;
  initialItems: DailyItem[];
  allSets: SheetDailySetState[];
  initialStreak: StreakStats;
  todayStr: string;
}

export function SheetDetailClient({
  sheet,
  initialSet,
  initialItems,
  allSets,
  initialStreak,
  todayStr,
}: SheetDetailClientProps) {
  const router = useRouter();
  const [dailySet, setDailySet] = useState<DailySet>(initialSet);
  const [items, setItems] = useState<DailyItem[]>(initialItems);
  const [streak, setStreak] = useState<StreakStats>(initialStreak);

  // Verification cooldown state
  const [checking, setChecking] = useState(false);
  const [cooldownSec, setCooldownSec] = useState<number>(0);

  // Swapping state
  const [swappingItemId, setSwappingItemId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Note editor states: itemId -> note text
  const [activeNoteItemId, setActiveNoteItemId] = useState<number | null>(null);
  const [noteTexts, setNoteTexts] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const item of initialItems) {
      if (item.note) map[item.id] = item.note;
    }
    return map;
  });
  const [savingNoteId, setSavingNoteId] = useState<number | null>(null);

  // Handle countdown timer
  useEffect(() => {
    if (dailySet.last_checked_at) {
      const elapsed = Date.now() - new Date(dailySet.last_checked_at).getTime();
      if (elapsed < 60_000) {
        setCooldownSec(Math.ceil((60_000 - elapsed) / 1000));
      }
    }
  }, [dailySet.last_checked_at]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const interval = setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldownSec]);

  // On-demand solve check
  const handleCheckNow = async () => {
    if (cooldownSec > 0 || checking) return;

    setChecking(true);
    setActionError(null);

    try {
      const res = await fetch(`/api/sheets/${sheet.id}/verify`, {
        method: "POST",
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Verification failed");
      }

      const data = await res.json();
      if (data.cooldown) {
        setCooldownSec(data.cooldownRemainingSeconds || 60);
      } else {
        setCooldownSec(60);
        if (data.items) {
          setItems(data.items);
        }
        router.refresh();
      }
    } catch (err: any) {
      setActionError(err.message || "Failed to verify solves");
    } finally {
      setChecking(false);
    }
  };

  // Swap problem
  const handleSwap = async (itemId: number) => {
    if (dailySet.swaps_used >= 2 || swappingItemId !== null) return;

    setSwappingItemId(itemId);
    setActionError(null);

    try {
      const res = await fetch(`/api/sheets/${sheet.id}/swap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to swap item");
      }

      const swapData = await res.json();
      setDailySet((prev) => ({ ...prev, swaps_used: prev.swaps_used + 1 }));
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, problem_id: swapData.newProblemId, canonical_id: swapData.newCanonicalId, note: null }
            : it
        )
      );
      router.refresh();
    } catch (err: any) {
      setActionError(err.message || "Swap failed");
    } finally {
      setSwappingItemId(null);
    }
  };

  // Save note on item
  const handleSaveNote = async (itemId: number) => {
    setSavingNoteId(itemId);
    const noteContent = noteTexts[itemId] || "";

    try {
      const res = await fetch(`/api/sheets/${sheet.id}/items/${itemId}/note`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: noteContent.trim() ? noteContent.trim() : null }),
      });

      if (res.ok) {
        setItems((prev) =>
          prev.map((it) => (it.id === itemId ? { ...it, note: noteContent.trim() || null } : it))
        );
        setActiveNoteItemId(null);
      }
    } catch (err) {
      console.error("Save note error:", err);
    } finally {
      setSavingNoteId(null);
    }
  };

  const solvedCount = items.filter((it) => it.solved_at !== null).length;
  const isAllSolved = items.length > 0 && solvedCount === items.length;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text)]">
      {/* Header */}
      <header className="w-full bg-[var(--surface)] border-b border-[var(--border)] py-4 px-6 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-xl font-bold tracking-tight text-[var(--accent)] hover:opacity-90">
              CpLore
            </Link>
            <Link
              href="/sheets"
              className="text-xs font-semibold px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            >
              ← Sheets
            </Link>
            <span className="text-[var(--muted)]">/</span>
            <span className="text-sm font-bold text-[var(--text)]">{sheet.name}</span>
          </div>

          <div className="flex items-center gap-4">
            <Link
              href="/settings"
              className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[var(--background)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] transition-colors"
            >
              Settings
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Title and Streak Banner */}
        <div className="flex flex-wrap items-center justify-between gap-6 mb-8 p-6 bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--text)]">{sheet.name}</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--border)] text-[var(--muted)] font-medium">
                {dailySet.tz}
              </span>
            </div>
            <p className="text-xs text-[var(--muted)] mt-1">
              Today's Set: <strong className="text-[var(--text)]">{dailySet.set_date}</strong> • Progress:{" "}
              <strong className={isAllSolved ? "text-emerald-500" : "text-[var(--text)]"}>
                {solvedCount} / {items.length} Solved
              </strong>
            </p>
          </div>

          {/* Streak Metrics */}
          <div className="flex items-center gap-6">
            <div className="text-center">
              <span className="text-xs text-[var(--muted)] block">Current Streak</span>
              <div className="flex items-center justify-center gap-1 mt-0.5">
                <span className="text-xl">🔥</span>
                <span className="text-2xl font-extrabold text-[var(--text)]">{streak.currentStreak}</span>
                <span className="text-xs text-[var(--muted)] font-medium">days</span>
              </div>
            </div>

            <div className="h-8 w-px bg-[var(--border)]" />

            <div className="text-center">
              <span className="text-xs text-[var(--muted)] block">Longest</span>
              <span className="text-xl font-bold text-[var(--text)] block mt-0.5">{streak.longestStreak}d</span>
            </div>

            <div className="h-8 w-px bg-[var(--border)]" />

            <div className="text-center">
              <span className="text-xs text-[var(--muted)] block">Total Days</span>
              <span className="text-xl font-bold text-[var(--text)] block mt-0.5">{streak.totalCompleteDays}</span>
            </div>
          </div>
        </div>

        {/* Loosening Notice Banner */}
        {dailySet.loosened && dailySet.loosened.length > 0 && (
          <div className="mb-6 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-3">
            <span className="text-base text-amber-500">ℹ️</span>
            <div>
              <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400">
                Filters Loosened to Match Daily Target
              </h4>
              <p className="text-xs text-amber-700/80 dark:text-amber-300/80 mt-0.5">
                The unsolved candidate pool was smaller than {sheet.problems_per_day}. The following ladder steps were
                automatically applied while preserving your tags: {dailySet.loosened.join(", ")}.
              </p>
            </div>
          </div>
        )}

        {/* Short By Notice Banner */}
        {dailySet.short_by > 0 && (
          <div className="mb-6 p-4 bg-blue-500/10 border border-blue-500/20 rounded-xl flex items-start gap-3">
            <span className="text-base text-blue-500">⚠️</span>
            <div>
              <h4 className="text-xs font-bold text-blue-600 dark:text-blue-400">
                Reduced Daily Set Size ({items.length} problems)
              </h4>
              <p className="text-xs text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                Even after all 6 loosening ladder steps, the catalog contained fewer matching problems. The set was
                created with {items.length} problems (short by {dailySet.short_by}).
              </p>
            </div>
          </div>
        )}

        {/* Action Error Banner */}
        {actionError && (
          <div className="mb-6 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-600 dark:text-red-400">
            {actionError}
          </div>
        )}

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-[var(--text)]">Today's Problem Checklist</h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
              {dailySet.swaps_used} / 2 swaps used today
            </span>
          </div>

          <button
            type="button"
            onClick={handleCheckNow}
            disabled={checking || cooldownSec > 0}
            className="text-xs font-semibold px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {checking
              ? "Checking Codeforces..."
              : cooldownSec > 0
              ? `Check now (${cooldownSec}s cooldown)`
              : "Check now"}
          </button>
        </div>

        {/* Problem Checklist Items */}
        <div className="space-y-4 mb-12">
          {items.map((item) => {
            const isSolved = item.solved_at !== null;
            // Parse CF problem ID (e.g. cf:1900:A -> contest 1900, index A)
            const parts = item.problem_id.split(":");
            const contestId = parts[1];
            const index = parts[2];
            const cfUrl = contestId && index ? `https://codeforces.com/contest/${contestId}/problem/${index}` : "#";

            return (
              <div
                key={item.id}
                className={`p-4 rounded-xl border transition-colors ${
                  isSolved
                    ? "bg-emerald-500/5 border-emerald-500/30"
                    : "bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/40"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  {/* Left: Position & Problem Info */}
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                        isSolved ? "bg-emerald-500 text-white" : "bg-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      {isSolved ? "✓" : `#${item.position}`}
                    </span>

                    <div>
                      <a
                        href={cfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-bold text-[var(--text)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1.5"
                      >
                        {item.problem_id.replace(/^cf:/, "Codeforces ")}
                        <span className="text-xs text-[var(--muted)]">↗</span>
                      </a>
                      <span className="text-xs text-[var(--muted)] block mt-0.5">
                        {isSolved
                          ? `Solved on set date: ${new Date(item.solved_at!).toLocaleTimeString()}`
                          : "Unsolved"}
                      </span>
                    </div>
                  </div>

                  {/* Right: Actions (Swap, Note toggle, Solve status) */}
                  <div className="flex items-center gap-3">
                    {/* Note button */}
                    <button
                      type="button"
                      onClick={() => setActiveNoteItemId(activeNoteItemId === item.id ? null : item.id)}
                      className="text-xs px-2.5 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                    >
                      {item.note ? "Edit Note 📝" : "+ Note"}
                    </button>

                    {/* Swap button (unsolved items only, max 2 swaps) */}
                    {!isSolved && (
                      <button
                        type="button"
                        onClick={() => handleSwap(item.id)}
                        disabled={dailySet.swaps_used >= 2 || swappingItemId !== null}
                        title={
                          dailySet.swaps_used >= 2
                            ? "Daily limit of 2 swaps reached"
                            : "Swap this unsolved problem for a replacement"
                        }
                        className="text-xs px-2.5 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {swappingItemId === item.id ? "Swapping..." : "Swap ↻"}
                      </button>
                    )}

                    {/* Status Badge */}
                    <span
                      className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                        isSolved
                          ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                          : "bg-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      {isSolved ? "Solved" : "Pending"}
                    </span>
                  </div>
                </div>

                {/* Note Editor Drawer */}
                {activeNoteItemId === item.id && (
                  <div className="mt-4 pt-3 border-t border-[var(--border)] space-y-2">
                    <textarea
                      rows={2}
                      placeholder="Personal notes, editorial insights, or tricky test cases (up to 2000 chars)..."
                      value={noteTexts[item.id] || ""}
                      maxLength={2000}
                      onChange={(e) => setNoteTexts({ ...noteTexts, [item.id]: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[var(--muted)]">
                        {(noteTexts[item.id] || "").length} / 2000 characters
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveNoteItemId(null)}
                          className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveNote(item.id)}
                          disabled={savingNoteId === item.id}
                          className="text-xs font-semibold px-3 py-1 rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors shadow-xs"
                        >
                          {savingNoteId === item.id ? "Saving..." : "Save Note"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Display Note if saved and editor closed */}
                {activeNoteItemId !== item.id && item.note && (
                  <div className="mt-3 pt-2 border-t border-[var(--border)] text-xs text-[var(--muted)] italic">
                    Note: {item.note}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Heatmap Section */}
        <div className="mt-12">
          <StreakHeatmap sets={allSets} todayStr={todayStr} />
        </div>
      </main>
    </div>
  );
}

