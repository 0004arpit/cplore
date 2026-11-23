import React from "react";

/**
 * Shared footer on every page (spec 0 & locked rule):
 * "CpLore is not affiliated with Codeforces."
 */
export function Footer() {
  return (
    <footer className="w-full border-t border-[var(--border)] py-6 mt-12 text-center text-sm text-[var(--muted)]">
      <div className="max-w-7xl mx-auto px-4">
        <p>CpLore is not affiliated with Codeforces.</p>
      </div>
    </footer>
  );
}

