import React, { useState } from "react";
import { ResponseContest, ResponseProblem, ProblemStatus } from "@/lib/providers/codeforces/classify";

interface ContestViewProps {
  contests: ResponseContest[];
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

function getStatusBadge(status: ProblemStatus) {
  switch (status) {
    case "solved_in_contest":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-green)] text-white">
          <span>✓</span> Solved
        </span>
      );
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

export function ContestView({ contests }: ContestViewProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    // Expand first 3 contests by default
    const init: Record<string, boolean> = {};
    contests.slice(0, 3).forEach((c) => {
      init[c.id] = true;
    });
    return init;
  });

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex flex-col gap-4">
      {contests.map((c) => {
        const isExp = expanded[c.id] ?? false;
        const dateStr = c.start ? new Date(c.start).toLocaleDateString() : "Date Unknown";

        return (
          <div
            key={c.id}
            className="border border-[var(--border)] rounded-lg bg-[var(--surface)] overflow-hidden shadow-sm"
          >
            {/* Contest Header */}
            <div
              onClick={() => toggleExpand(c.id)}
              className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-[var(--background)] transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-[var(--accent)]">{isExp ? "▼" : "▶"}</span>
                <div>
                  <h3 className="font-semibold text-[var(--text)] text-base">{c.name}</h3>
                  <div className="flex items-center gap-2 mt-1 text-xs text-[var(--muted)]">
                    <span>{dateStr}</span>
                    <span>•</span>
                    <span className="uppercase font-medium px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)]">
                      {c.division || "other"}
                    </span>
                    <span>•</span>
                    <span>
                      Solved {c.solvedTotal} of {c.total}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs">
                {/* Participation Badges */}
                <div className="flex items-center gap-1">
                  {c.modes.map((m) => (
                    <span
                      key={m}
                      className="px-2 py-0.5 rounded font-bold bg-[var(--border)] text-[var(--text)]"
                      title={m === "L" ? "Live" : m === "V" ? "Virtual" : "Out of Competition"}
                    >
                      {m}
                    </span>
                  ))}
                </div>

                {/* Rating Change */}
                {c.ratingChange !== null && (
                  <span
                    className={`font-semibold px-2 py-0.5 rounded ${
                      c.ratingChange > 0
                        ? "text-[var(--status-green)]"
                        : c.ratingChange < 0
                        ? "text-[var(--status-red)]"
                        : "text-[var(--muted)]"
                    }`}
                  >
                    {c.ratingChange > 0 ? `+${c.ratingChange}` : c.ratingChange}
                  </span>
                )}
              </div>
            </div>

            {/* Expandable Problems Table */}
            {isExp && (
              <div className="border-t border-[var(--border)] overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--background)] text-xs text-[var(--muted)] border-b border-[var(--border)]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Index</th>
                      <th className="py-2.5 px-4 font-semibold">Problem</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold">Rating</th>
                      <th className="py-2.5 px-4 font-semibold">Failed Attempts</th>
                      <th className="py-2.5 px-4 font-semibold">Time to Solve</th>
                      <th className="py-2.5 px-4 font-semibold">Global Solved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {c.problems.map((p) => (
                      <tr key={p.id} className="hover:bg-[var(--background)] transition-colors">
                        <td className="py-3 px-4 font-medium text-[var(--text)]">
                          <span className="font-mono">{p.index}</span>
                          {p.group && p.group !== p.index && (
                            <span className="ml-1 text-[10px] text-[var(--muted)]">({p.group})</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-[var(--text)] hover:text-[var(--accent)] hover:underline"
                          >
                            {p.name}
                          </a>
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
                        <td className="py-3 px-4">{getStatusBadge(p.status)}</td>
                        <td className="py-3 px-4 font-mono text-xs">
                          {p.rating !== null ? (
                            p.rating
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--border)] text-[var(--muted)]">
                              Unrated
                            </span>
                          )}
                        </td>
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
                          {p.solvedBy.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

