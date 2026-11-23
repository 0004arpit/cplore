"use client";

import React, { useRef, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

export interface HeaderProfile {
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
}

interface HeaderProps {
  handle: string;
  displayHandle: string;
  profile: HeaderProfile | null;
  ageMinutes?: number;
  phase2Status?: "warm" | "pending" | "loaded" | "failed";
  onRetryPhase2?: () => void;
  isCold?: boolean;
}

export function Header({
  handle,
  displayHandle,
  profile,
  ageMinutes,
  phase2Status = "warm",
  onRetryPhase2,
  isCold,
}: HeaderProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchVal, setSearchVal] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchVal.trim();
    if (!trimmed) return;
    router.push(`/cf/${encodeURIComponent(trimmed)}`);
  };

  const isPending = phase2Status === "pending";
  const isFailed = phase2Status === "failed";

  return (
    <header className="w-full bg-[var(--surface)] border-b border-[var(--border)] py-4 px-6 shadow-sm">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        {/* Brand and Current Handle */}
        <div className="flex items-center gap-4">
          <a href="/" className="text-xl font-bold tracking-tight text-[var(--accent)] hover:opacity-90">
            CpLore
          </a>
          <span className="text-[var(--muted)]">/</span>
          <div className="flex items-baseline gap-2">
            <h1 className="text-2xl font-bold text-[var(--text)]">{displayHandle}</h1>
            {profile?.rank && !isPending && (
              <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-[var(--border)] text-[var(--muted)] capitalize">
                {profile.rank}
              </span>
            )}
          </div>
        </div>

        {/* Search input in header (press / to focus) */}
        <form onSubmit={handleSearchSubmit} className="hidden md:flex items-center">
          <div className="flex items-center border border-[var(--border)] focus-within:border-[var(--accent)] rounded-lg bg-[var(--background)] px-2.5 py-1 transition-colors">
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search handle... (press '/')"
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              className="bg-transparent text-xs text-[var(--text)] focus:outline-none w-48"
            />
          </div>
        </form>

        {/* Profile Stats, Sync status, and Theme Toggle */}
        <div className="flex items-center gap-4 text-sm">
          {isPending ? (
            <div className="flex items-center gap-4">
              <div>
                <span className="text-[var(--muted)] text-xs block">Rating</span>
                <span className="inline-block w-14 h-5 bg-[var(--border)] rounded animate-pulse mt-0.5" />
              </div>
              <div>
                <span className="text-[var(--muted)] text-xs block">Max</span>
                <span className="inline-block w-14 h-5 bg-[var(--border)] rounded animate-pulse mt-0.5" />
              </div>
              {isCold && (
                <span className="hidden sm:inline-block text-xs px-2 py-0.5 rounded bg-[var(--border)] text-[var(--muted)]">
                  First lookup takes a few seconds...
                </span>
              )}
            </div>
          ) : isFailed ? (
            <div className="flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-600 dark:text-amber-400">
              <span>Rating data unavailable: Codeforces did not respond.</span>
              {onRetryPhase2 && (
                <button
                  type="button"
                  onClick={onRetryPhase2}
                  className="px-2 py-0.5 bg-amber-600 text-white rounded font-medium hover:bg-amber-700 transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          ) : profile?.rating !== null && profile?.rating !== undefined ? (
            <div className="flex items-center gap-4">
              <div>
                <span className="text-[var(--muted)] text-xs block">Rating</span>
                <span className="font-semibold text-lg text-[var(--text)]">{profile.rating}</span>
              </div>
              {profile?.maxRating && (
                <div>
                  <span className="text-[var(--muted)] text-xs block">Max</span>
                  <span className="font-semibold text-lg text-[var(--muted)]">{profile.maxRating}</span>
                </div>
              )}
            </div>
          ) : (
            <span className="text-xs px-2.5 py-1 rounded bg-[var(--border)] text-[var(--muted)]">
              Unrated
            </span>
          )}

          {ageMinutes !== undefined && !isPending && (
            <div className="hidden sm:block text-xs text-[var(--muted)]">
              {ageMinutes === 0 ? "Just synced" : `Cached ${ageMinutes}m ago`}
            </div>
          )}

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
