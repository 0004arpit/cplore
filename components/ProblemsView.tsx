import React from "react";
import { ProblemWithContestContext } from "@/lib/analyzer/sort";
import { ProblemStatus } from "@/lib/providers/codeforces/classify";
import { formatDateUtc, formatNumber } from "@/lib/format";

interface ProblemsViewProps {
  problems: ProblemWithContestContext[];
}

function formatTime(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "-";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs.toString().padStart(2, "0")}s`;
}

function formatFails(fails: Record<string, number>): string {
  const parts = Object.entries(fails)
    .filter(([, count]) => count > 0)
    .map(([verdict, count]) => {
      let short = verdict;
      if (verdict === "WRONG_ANSWER") short = "WA";
      else if (verdict === "COMPILATION_ERROR") short = "CE";
      else if (verdict === "TIME_LIMIT_EXCEEDED") short = "TLE";
      else if (verdict === "MEMORY_LIMIT_EXCEEDED") short = "MLE";
      else if (verdict === "RUNTIME_ERROR") short = "RTE";
      return `${count} ${short}`;
    });

  return parts.length > 0 ? parts.join(", ") : "-";
}

function getStatusBadge(status: ProblemStatus, mode?: "C" | "O" | "V" | "P" | null) {
  switch (status) {
    case "solved_in_contest": {
      const badge = mode === "C" ? "L" : mode === "V" ? "V" : mode === "O" ? "O" : null;
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-green)] text-white">
          <span>✓</span> Solved
          {badge && (
            <span
              className="px-1 rounded bg-black/25 text-[10px] font-bold tracking-wider"
              title={badge === "L" ? "Live" : badge === "V" ? "Virtual" : "Out of Competition"}
            >
              {badge}
            </span>
          )}
        </span>
      );
    }
    case "upsolved":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-gold)] text-white">
          <span>★</span> Upsolved
        </span>
      );
    case "attempted":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-red)] text-white">
          <span>✕</span> Attempted
        </span>
      );
    case "never":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-sky)] text-white">
          <span>○</span> Never Attempted
        </span>
      );
  }
}

export function ProblemsView({ problems }: ProblemsViewProps) {
  return (
    <div className="border border-[var(--border)] rounded-lg bg-[var(--surface)] overflow-x-auto shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-[var(--background)] text-xs text-[var(--muted)] border-b border-[var(--border)]">
          <tr>
            <th className="py-3 px-4 font-semibold">Problem</th>
            <th className="py-3 px-4 font-semibold">Status</th>
            <th className="py-3 px-4 font-semibold">Rating</th>
            <th className="py-3 px-4 font-semibold">Division</th>
            <th className="py-3 px-4 font-semibold">Date</th>
            <th className="py-3 px-4 font-semibold">Failed Attempts</th>
            <th className="py-3 px-4 font-semibold">Time to Solve</th>
            <th className="py-3 px-4 font-semibold">Global Solved</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {problems.map((p) => {
            const dateStr = formatDateUtc(p.contestStart);

            return (
              <tr key={p.id} className="hover:bg-[var(--background)] transition-colors">
                <td className="py-3 px-4">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono font-semibold text-[var(--accent)]">
                      {p.index}
                    </span>
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[var(--text)] hover:text-[var(--accent)] hover:underline"
                    >
                      {p.name}
                    </a>
                  </div>
                  {p.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {p.tags.map((t) => (
                        <span
                          key={t}
                          className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--background)] text-[var(--muted)]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </td>

                <td className="py-3 px-4">{getStatusBadge(p.status, p.mode)}</td>

                <td className="py-3 px-4 font-mono text-xs">
                  {p.rating !== null ? (
                    p.rating
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--border)] text-[var(--muted)]">
                      Unrated
                    </span>
                  )}
                </td>

                <td className="py-3 px-4">
                  <span className="uppercase text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]">
                    {p.contestDivision || "other"}
                  </span>
                </td>

                <td className="py-3 px-4 text-xs text-[var(--muted)]">{dateStr}</td>

                <td className="py-3 px-4 text-xs font-mono">
                  {p.failed > 0 ? (
                    <span className="text-[var(--status-red)] font-semibold">
                      {formatFails(p.fails)}
                    </span>
                  ) : (
                    <span className="text-[var(--muted)]">-</span>
                  )}
                </td>

                <td className="py-3 px-4 text-xs font-mono text-[var(--muted)]">
                  {p.status === "solved_in_contest" ? formatTime(p.solvedAtSec) : "-"}
                </td>

                <td className="py-3 px-4 text-xs text-[var(--muted)]">
                  {formatNumber(p.solvedBy)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

