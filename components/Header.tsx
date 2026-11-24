"use client";

import React, { useRef, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

export interface HeaderProfile {
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
}

export interface HeaderUser {
  id: string;
  email?: string;
  displayName?: string;
  linkedHandle?: string | null;
}

interface HeaderProps {
  handle: string;
  displayHandle: string;
  profile: HeaderProfile | null;
  ageMinutes?: number;
  phase2Status?: "warm" | "pending" | "loaded" | "failed";
  onRetryPhase2?: () => void;
  isCold?: boolean;
  currentUser?: HeaderUser | null;
  showSheets?: boolean;
  showSocial?: boolean;
}

export function Header({
  handle,
  displayHandle,
  profile,
  ageMinutes,
  phase2Status = "warm",
  onRetryPhase2,
  isCold,
  currentUser,
  showSheets,
  showSocial,
}: HeaderProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchVal, setSearchVal] = useState("");
  const [user, setUser] = useState<HeaderUser | null>(currentUser ?? null);
  const [sheetsEnabled, setSheetsEnabled] = useState(
    showSheets ?? (process.env.NEXT_PUBLIC_FEATURE_SHEETS === "true")
  );
  const [socialEnabled, setSocialEnabled] = useState(
    showSocial ?? (process.env.NEXT_PUBLIC_FEATURE_SOCIAL === "true")
  );
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const err = params.get("error");
      if (err) {
        const errorMessages: Record<string, string> = {
          access_denied: "Google sign-in was cancelled or access was denied. If testing, please ensure your email is added to the Google OAuth consent test users.",
          auth_exchange_failed: "Could not complete sign-in. Your session code may have expired. Please try again.",
          missing_code: "Sign-in could not be completed because no authorization code was received.",
          auth_error: "Authentication service error. Please try again shortly.",
          auth_callback_error: "An unexpected error occurred during sign-in. Please try again.",
        };
        setAuthError(errorMessages[err] || `Authentication error (${err}). Please try again.`);
      }
    }
  }, []);

  useEffect(() => {
    if (currentUser !== undefined) {
      setUser(currentUser);
      return;
    }
    async function fetchUser() {
      try {
        const res = await fetch("/api/account/profile");
        if (res.ok) {
          const data = await res.json();
          if (data?.sheetsEnabled !== undefined) {
            setSheetsEnabled(data.sheetsEnabled);
          }
          if (data?.socialEnabled !== undefined) {
            setSocialEnabled(data.socialEnabled);
          }
          if (data?.profile) {
            setUser({
              id: data.profile.id,
              displayName: data.profile.display_name,
              linkedHandle: data.linkedHandle || null,
            });
          }
        }
      } catch {
        // guest mode
      }
    }
    fetchUser();
  }, [currentUser]);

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
  const isMe = Boolean(
    user?.linkedHandle &&
      user.linkedHandle.toLowerCase() === handle.toLowerCase()
  );

  return (
    <>
      {authError && (
        <div className="w-full bg-red-500/10 border-b border-red-500/30 px-6 py-2.5 text-xs text-red-600 dark:text-red-400 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span>⚠️</span>
            <span>{authError}</span>
          </span>
          <button
            type="button"
            onClick={() => setAuthError(null)}
            className="text-xs text-[var(--muted)] hover:text-[var(--text)] ml-4 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      <header className="w-full bg-[var(--surface)] border-b border-[var(--border)] py-4 px-6 shadow-sm">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        {/* Brand and Current Handle */}
        <div className="flex items-center gap-3">
          <a
            href="/"
            className="text-xl font-bold tracking-tight text-[var(--accent)] hover:opacity-90"
          >
            CpLore
          </a>
          <a
            href="/contests"
            className="text-xs font-semibold px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
          >
            Calendar
          </a>
          {sheetsEnabled && (
            <a
              href="/sheets"
              className="text-xs font-semibold px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
            >
              Sheets
            </a>
          )}
          {socialEnabled && (
            <a
              href="/social"
              className="text-xs font-semibold px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
            >
              Social
            </a>
          )}
          <span className="text-[var(--muted)]">/</span>
          <div className="flex items-baseline gap-2">
            <h1 className="text-2xl font-bold text-[var(--text)]">
              {displayHandle}
            </h1>
            {isMe && (
              <span
                data-testid="me-badge"
                className="text-xs px-2 py-0.5 rounded-full font-bold bg-[var(--accent)] text-white shadow-xs"
              >
                Me
              </span>
            )}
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

        {/* Profile Stats, Auth status, and Theme Toggle */}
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
                <span className="font-semibold text-lg text-[var(--text)]">
                  {profile.rating}
                </span>
              </div>
              {profile?.maxRating && (
                <div>
                  <span className="text-[var(--muted)] text-xs block">Max</span>
                  <span className="font-semibold text-lg text-[var(--muted)]">
                    {profile.maxRating}
                  </span>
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

          {/* User Auth Section */}
          {user ? (
            <div className="flex items-center gap-2.5">
              <a
                href="/settings"
                className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[var(--background)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] transition-colors"
              >
                {user.linkedHandle || user.displayName || "Settings"}
              </a>
              <form action="/auth/signout" method="POST">
                <button
                  type="submit"
                  className="text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                >
                  Sign out
                </button>
              </form>
            </div>
          ) : (
            <a
              href={`/auth/login?next=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname + window.location.search : "/")}`}
              className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer shadow-xs inline-block"
            >
              Sign in with Google
            </a>
          )}

          <ThemeToggle />
        </div>
      </div>
    </header>
    </>
  );
}
