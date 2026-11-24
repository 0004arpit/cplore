"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

interface Sheet {
  id: number;
  name: string;
  filters: any;
  problems_per_day: number;
  paused: boolean;
  archived: boolean;
  created_at: string;
}

interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  totalCompleteDays: number;
}

interface SheetsListClientProps {
  initialSheets: Sheet[];
  user: {
    id: string;
    email?: string;
  };
}

export function SheetsListClient({ initialSheets }: SheetsListClientProps) {
  const router = useRouter();
  const [sheets, setSheets] = useState<Sheet[]>(initialSheets);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState("");
  const [problemsPerDay, setProblemsPerDay] = useState(10);
  const [ratingMin, setRatingMin] = useState<number | "">(1200);
  const [ratingMax, setRatingMax] = useState<number | "">(1600);
  const [maxAgeYears, setMaxAgeYears] = useState<number | "">(3);
  const [tagsStr, setTagsStr] = useState("dp, math");
  const [tagMode, setTagMode] = useState<"any" | "all">("any");
  const [solvedMin, setSolvedMin] = useState<number | "">("");
  const [solvedMax, setSolvedMax] = useState<number | "">("");

  // Pool size preview state
  const [poolSize, setPoolSize] = useState<number | null>(null);
  const [calculatingPool, setCalculatingPool] = useState(false);

  // Query live pool size on filter changes
  useEffect(() => {
    const timer = setTimeout(async () => {
      setCalculatingPool(true);
      try {
        const filters: any = {};
        if (ratingMin !== "") filters.rating_min = Number(ratingMin);
        if (ratingMax !== "") filters.rating_max = Number(ratingMax);
        if (maxAgeYears !== "") filters.max_age_years = Number(maxAgeYears);
        if (solvedMin !== "") filters.solved_min = Number(solvedMin);
        if (solvedMax !== "") filters.solved_max = Number(solvedMax);
        filters.tag_mode = tagMode;

        const tagList = tagsStr
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        if (tagList.length > 0) filters.tags = tagList;

        const res = await fetch("/api/sheets/pool", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filters }),
        });

        if (res.ok) {
          const data = await res.json();
          setPoolSize(data.poolSize);
        }
      } catch {
        // ignore preview errors
      } finally {
        setCalculatingPool(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [ratingMin, ratingMax, maxAgeYears, tagsStr, tagMode, solvedMin, solvedMax]);

  const handleCreateSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setErrorMsg(null);

    try {
      const filters: any = {};
      if (ratingMin !== "") filters.rating_min = Number(ratingMin);
      if (ratingMax !== "") filters.rating_max = Number(ratingMax);
      if (maxAgeYears !== "") filters.max_age_years = Number(maxAgeYears);
      if (solvedMin !== "") filters.solved_min = Number(solvedMin);
      if (solvedMax !== "") filters.solved_max = Number(solvedMax);
      filters.tag_mode = tagMode;

      const tagList = tagsStr
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      if (tagList.length > 0) filters.tags = tagList;

      const res = await fetch("/api/sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          problems_per_day: problemsPerDay,
          filters,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to create sheet");
      }

      const { sheet: newSheet } = await res.json();
      setSheets([newSheet, ...sheets]);
      setShowCreate(false);
      setName("");
      router.refresh();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to create sheet");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSheet = async (sheetId: number) => {
    if (!confirm("Are you sure you want to delete this sheet and its history?")) return;

    try {
      const res = await fetch(`/api/sheets/${sheetId}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setSheets(sheets.filter((s) => s.id !== sheetId));
        router.refresh();
      }
    } catch (err) {
      console.error("Delete sheet error:", err);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text)]">
      {/* Top Header */}
      <header className="w-full bg-[var(--surface)] border-b border-[var(--border)] py-4 px-6 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-xl font-bold tracking-tight text-[var(--accent)] hover:opacity-90">
              CpLore
            </Link>
            <Link
              href="/contests"
              className="text-xs font-semibold px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            >
              Calendar
            </Link>
            <span className="text-xs font-semibold px-2 py-1 rounded bg-[var(--accent)] text-white shadow-xs">
              Sheets
            </span>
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

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Header & Create Action */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-[var(--text)]">Personal Practice Sheets</h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              Curated daily problem sets tailored to your rating and topics. Practice consistently to build your streak.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--muted)]">{sheets.length} / 10 sheets</span>
            {sheets.length < 10 && (
              <button
                type="button"
                onClick={() => setShowCreate(!showCreate)}
                className="text-xs font-semibold px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-xs transition-colors cursor-pointer"
              >
                {showCreate ? "Cancel" : "+ New Sheet"}
              </button>
            )}
          </div>
        </div>

        {/* Create Sheet Form Card */}
        {showCreate && (
          <form
            onSubmit={handleCreateSheet}
            className="mb-8 p-6 bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-sm space-y-4"
          >
            <h2 className="text-lg font-semibold text-[var(--text)]">Create Practice Sheet</h2>

            {errorMsg && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-600 dark:text-red-400">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">Sheet Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 1400 DP Grind"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  className="w-full text-xs px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">Problems Per Day (1–30)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={problemsPerDay}
                  onChange={(e) => setProblemsPerDay(parseInt(e.target.value, 10) || 10)}
                  className="w-full text-xs px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">Rating Range (min – max)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step={100}
                    placeholder="Min (e.g. 1200)"
                    value={ratingMin}
                    onChange={(e) => setRatingMin(e.target.value ? Number(e.target.value) : "")}
                    className="w-1/2 text-xs px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <span className="text-[var(--muted)]">–</span>
                  <input
                    type="number"
                    step={100}
                    placeholder="Max (e.g. 1600)"
                    value={ratingMax}
                    onChange={(e) => setRatingMax(e.target.value ? Number(e.target.value) : "")}
                    className="w-1/2 text-xs px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">Max Age (Years)</label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  placeholder="e.g. 3"
                  value={maxAgeYears}
                  onChange={(e) => setMaxAgeYears(e.target.value ? Number(e.target.value) : "")}
                  className="w-full text-xs px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">Tags & Match Mode</label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    placeholder="comma-separated tags: dp, math, greedy"
                    value={tagsStr}
                    onChange={(e) => setTagsStr(e.target.value)}
                    className="flex-1 text-xs px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <div className="flex items-center border border-[var(--border)] rounded-lg p-0.5 bg-[var(--background)]">
                    <button
                      type="button"
                      onClick={() => setTagMode("any")}
                      className={`text-xs px-3 py-1 rounded font-medium transition-colors ${
                        tagMode === "any" ? "bg-[var(--accent)] text-white shadow-xs" : "text-[var(--muted)]"
                      }`}
                    >
                      Any
                    </button>
                    <button
                      type="button"
                      onClick={() => setTagMode("all")}
                      className={`text-xs px-3 py-1 rounded font-medium transition-colors ${
                        tagMode === "all" ? "bg-[var(--accent)] text-white shadow-xs" : "text-[var(--muted)]"
                      }`}
                    >
                      All
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Pool Size Counter */}
            <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
              <div className="text-xs text-[var(--muted)]">
                {calculatingPool ? (
                  <span>Calculating pool size...</span>
                ) : poolSize !== null ? (
                  <span>
                    Candidate Pool: <strong className="text-[var(--text)]">{poolSize}</strong> matching unsolved problems
                  </span>
                ) : (
                  <span>Ready</span>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="text-xs font-semibold px-5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading ? "Creating..." : "Save Sheet"}
              </button>
            </div>
          </form>
        )}

        {/* Sheets Grid */}
        {sheets.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-[var(--border)] rounded-2xl bg-[var(--surface)]">
            <h3 className="text-base font-semibold text-[var(--text)]">No practice sheets created yet</h3>
            <p className="text-xs text-[var(--muted)] mt-1 mb-4">
              Create your first sheet to start getting daily personalized problem sets.
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="text-xs font-semibold px-4 py-2 rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              + Create Practice Sheet
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {sheets.map((s) => (
              <div
                key={s.id}
                className="p-5 bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-xs flex flex-col justify-between hover:border-[var(--accent)]/50 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="text-base font-bold text-[var(--text)] line-clamp-1">{s.name}</h3>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--border)] text-[var(--muted)]">
                      {s.problems_per_day}/day
                    </span>
                  </div>

                  {/* Filter chips */}
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {s.filters?.rating_min || s.filters?.rating_max ? (
                      <span className="text-xs px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]">
                        Rating: {s.filters.rating_min || "min"}–{s.filters.rating_max || "max"}
                      </span>
                    ) : null}
                    {s.filters?.tags?.length ? (
                      <span className="text-xs px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]">
                        {s.filters.tags.join(", ")} ({s.filters.tag_mode || "any"})
                      </span>
                    ) : null}
                    {s.filters?.max_age_years ? (
                      <span className="text-xs px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]">
                        ≤ {s.filters.max_age_years} yrs
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => handleDeleteSheet(s.id)}
                    className="text-xs text-red-500 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    Delete
                  </button>

                  <Link
                    href={`/sheets/${s.id}`}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors shadow-xs"
                  >
                    Open Today's Set →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

