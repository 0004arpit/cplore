import React from "react";
import Link from "next/link";

export default function RootNotFound() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
      <h2 className="text-2xl font-bold text-[var(--text)]">Page Not Found</h2>
      <p className="mt-2 text-sm text-[var(--muted)]">
        The page you are looking for does not exist or may have moved.
      </p>
      <Link
        href="/"
        className="mt-6 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors inline-block"
      >
        Return Home
      </Link>
    </div>
  );
}

