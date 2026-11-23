import React from "react";

export default function GoodbyePage() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-auto">
      <div className="p-8 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-full bg-[var(--status-green)]/10 text-[var(--status-green)] flex items-center justify-center mx-auto text-2xl font-bold">
          ✓
        </div>
        <h1 className="text-2xl font-extrabold text-[var(--text)] tracking-tight">
          Account Deleted
        </h1>
        <p className="text-sm text-[var(--muted)] leading-relaxed">
          Your account and all associated personal data have been permanently removed from CpLore.
        </p>
        <p className="text-xs text-[var(--muted)]">
          Public Codeforces search and contest calendar remain freely accessible without an account.
        </p>
        <div className="pt-2">
          <a
            href="/"
            className="inline-block px-5 py-2.5 rounded-lg font-semibold text-xs bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors"
          >
            Return to Home
          </a>
        </div>
      </div>
    </div>
  );
}
