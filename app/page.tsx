"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function HomePage() {
  const [handle, setHandle] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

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
      <div className="w-full flex justify-end p-4 max-w-7xl mx-auto">
        <ThemeToggle />
      </div>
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
    </main>
    </div>
  );
}

