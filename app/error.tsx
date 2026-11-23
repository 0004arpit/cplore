"use client";

import React from "react";
import Link from "next/link";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isCfUnavailable = error.message?.toLowerCase().includes("codeforces");

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
      <h2 className="text-2xl font-bold text-[var(--text)]">
        {isCfUnavailable ? "Codeforces is not responding" : "Something went wrong"}
      </h2>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {isCfUnavailable
          ? "Codeforces is temporarily unreachable or rate-limiting requests. Try again in a few minutes."
          : "An unexpected error occurred. Please try again."}
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={() => reset()}
          className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors"
        >
          Try Again
        </button>
        <Link
          href="/"
          className="px-4 py-2 bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-sm font-medium rounded-lg hover:border-[var(--accent)] transition-colors"
        >
          Home
        </Link>
      </div>
    </div>
  );
}

