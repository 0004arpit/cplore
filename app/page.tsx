"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function HomePage() {
  const [handle, setHandle] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [user, setUser] = useState<{
    id: string;
    displayName?: string;
    linkedHandle?: string | null;
  } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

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

    fetch("/api/account/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.profile) {
          setUser({
            id: data.profile.id,
            displayName: data.profile.display_name,
            linkedHandle: data.linkedHandle || null,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("cplore_recent_searches");
      if (stored) {
        setRecentSearches(JSON.parse(stored));
      }
    } catch {
      // localStorage unavailable or disabled
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== inputRef.current) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = handle.trim();
    if (!trimmed) return;

    try {
      const updated = [trimmed, ...recentSearches.filter((s) => s.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
      setRecentSearches(updated);
      localStorage.setItem("cplore_recent_searches", JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }

    router.push(`/cf/${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="flex-1 flex flex-col">
      <div className="w-full flex justify-between items-center p-4 max-w-7xl mx-auto">
        <a
          href="/contests"
          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors flex items-center gap-1.5 shadow-xs"
        >
          <span>📅 Upcoming Contests</span>
        </a>
        <div className="flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-2">
              <a
                href="/settings"
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors shadow-xs"
              >
                {user.linkedHandle || user.displayName || "Settings"}
              </a>
              <form action="/auth/signout" method="POST">
                <button
                  type="submit"
                  className="text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer px-1 py-1"
                >
                  Sign out
                </button>
              </form>
            </div>
          ) : (
            <a
              href="/auth/login?next=/"
              className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] transition-colors shadow-xs"
            >
              Sign in with Google
            </a>
          )}
          <ThemeToggle />
        </div>
      </div>

      {authError && (
        <div className="w-full max-w-2xl mx-auto px-4 mt-2">
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-center justify-between shadow-xs">
            <span className="flex items-center gap-2">
              <span>⚠️</span>
              <span>{authError}</span>
            </span>
            <div className="flex items-center gap-3">
              <a
                href="/auth/login?next=/"
                className="underline hover:text-red-700 dark:hover:text-red-300 font-semibold"
              >
                Try again
              </a>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="text-[var(--muted)] hover:text-[var(--text)] font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-4xl md:text-5xl font-extrabold text-[var(--accent)] tracking-tight">
          CpLore
        </h1>
        <p className="mt-3 text-[var(--muted)] text-base md:text-lg">
          Deep Codeforces contest performance analyzer. Every problem, accurate status, failure breakdowns, and division twins.
        </p>
      </div>

      <form onSubmit={handleSubmit} action="/cf" method="GET" className="w-full relative">
        <div className="flex items-center border-2 border-[var(--border)] focus-within:border-[var(--accent)] rounded-xl bg-[var(--surface)] p-2 shadow-sm transition-colors">
          <input
            ref={inputRef}
            type="text"
            name="handle"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="Search Codeforces handle... (press '/' to focus)"
            className="flex-1 bg-transparent px-3 py-2 text-base text-[var(--text)] focus:outline-none"
            autoFocus
          />
          <button
            type="submit"
            className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium px-5 py-2.5 rounded-lg transition-colors text-sm"
          >
            Analyze
          </button>
        </div>
      </form>

      {/* Recent searches */}
      {recentSearches.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--muted)]">
          <span>Recent:</span>
          {recentSearches.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => router.push(`/cf/${encodeURIComponent(s)}`)}
              className="px-2.5 py-1 rounded-full bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Quick link to Calendar */}
      <div className="mt-10 pt-6 border-t border-[var(--border)] w-full text-center">
        <a
          href="/contests"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] transition-colors"
        >
          <span>📅 View Upcoming Codeforces Contests & ICS Feed</span>
          <span className="text-[var(--accent)]">→</span>
        </a>
      </div>
    </main>
    </div>
  );
}

