import React from "react";

export default function Loading() {
  return (
    <div className="flex-1 flex flex-col">
      <div className="h-20 bg-[var(--surface)] border-b border-[var(--border)] animate-pulse" />
      <div className="max-w-7xl mx-auto px-4 py-8 w-full flex flex-col gap-6">
        <div className="p-4 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--muted)]">
          Fetching profile and submissions from Codeforces... First lookup takes a few seconds.
        </div>
        <div className="flex flex-col md:flex-row gap-6">
          <div className="w-full md:w-64 h-96 bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse" />
          <div className="flex-1 flex flex-col gap-4">
            <div className="h-16 bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse" />
            <div className="h-64 bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

