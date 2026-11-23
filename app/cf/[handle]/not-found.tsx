import React from "react";

export default function NotFound() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
      <meta name="robots" content="noindex" />
      <h2 className="text-2xl font-bold text-[var(--text)]">User Not Found</h2>
      <p className="mt-2 text-sm text-[var(--muted)]">
        This Codeforces handle could not be found. Please check the spelling and try again.
      </p>
      <a
        href="/"
        className="mt-6 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors"
      >
        Search Another Handle
      </a>
    </div>
  );
}

