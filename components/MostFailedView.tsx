"use client";

import React from "react";
import { MostFailedProblem, formatVerdictBreakdown } from "@/lib/analyzer/most-failed";
import { PaginatedResult } from "@/lib/analyzer/paginate";

interface MostFailedViewProps {
  paged: PaginatedResult<MostFailedProblem>;
  unresolvedOnly: boolean;
  onToggleUnresolvedOnly: (val: boolean) => void;
  onPageChange: (page: number) => void;
}

export function MostFailedView({
  paged,
  unresolvedOnly,
  onToggleUnresolvedOnly,
  onPageChange,
}: MostFailedViewProps) {
  const problems = paged.items;
  const hasPrev = paged.currentPage > 1;
  const hasNext = paged.currentPage < paged.totalPages;

  return (
    <div className="flex flex-col gap-4">
      {/* View Header & Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-sm">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-[var(--text)]">
            Most Failed Problems ({paged.totalCount})
          </span>
          <span className="text-xs text-[var(--muted)]">
            Ranked by practice priority (unresolved red first)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[var(--text)]">
            <input
              type="checkbox"
              checked={unresolvedOnly}
              onChange={(e) => onToggleUnresolvedOnly(e.target.checked)}
              className="rounded border-[var(--border)] text-[var(--accent)] focus:ring-[var(--accent)]"
            />
            <span>Unresolved (Red) Only</span>
          </label>
        </div>
      </div>

      {/* Problems Table / Card List */}
      {problems.length === 0 ? (
        <div className="p-12 text-center bg-[var(--surface)] border border-[var(--border)] rounded-xl">
          <h4 className="text-base font-semibold text-[var(--text)]">No Failed Problems Found</h4>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {unresolvedOnly
              ? "No unresolved problems match current filters. All attempted problems in this view were accepted!"
              : "No problems with failed submissions match current filters."}
          </p>
        </div>
      ) : (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-x-auto shadow-sm">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--background)] text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Problem</th>
                <th className="py-3 px-4">Contest</th>
                <th className="py-3 px-4 text-center">Rating</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Failed Attempts</th>
                <th className="py-3 px-4">Failure Breakdown</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {problems.map((p, idx) => {
                const rankNum = (paged.currentPage - 1) * paged.pageSize + idx + 1;
                const cfContestNum = p.contestId.replace(/^cf:/, "");
                const contestUrl = `https://codeforces.com/contest/${cfContestNum}`;

                return (
                  <tr
                    key={p.id}
                    className="hover:bg-[var(--background)] transition-colors group"
                  >
                    {/* Rank */}
                    <td className="py-3.5 px-4 text-xs text-[var(--muted)] font-mono">
                      {rankNum}
                    </td>

                    {/* Problem Name & Index */}
                    <td className="py-3.5 px-4 font-medium">
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--text)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1.5"
                      >
                        <span className="font-mono font-bold text-xs px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)]">
                          {p.index}
                        </span>
                        <span>{p.name}</span>
                      </a>
                    </td>

                    {/* Contest */}
                    <td className="py-3.5 px-4 text-xs text-[var(--muted)] max-w-xs truncate">
                      <a
                        href={contestUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[var(--text)] hover:underline transition-colors"
                        title={p.contestName}
                      >
                        {p.contestName}
                      </a>
                    </td>

                    {/* Rating */}
                    <td className="py-3.5 px-4 text-center font-mono text-xs">
                      {p.rating !== null ? (
                        <span className="font-semibold text-[var(--text)]">{p.rating}</span>
                      ) : (
                        <span className="text-[var(--muted)]" title="Unrated">
                          ——
                        </span>
                      )}
                    </td>

                    {/* Status Badge */}
                    <td className="py-3.5 px-4 text-center">
                      {p.status === "attempted" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--status-red)] text-white shadow-xs">
                          ✕ Attempted
                        </span>
                      )}
                      {p.status === "upsolved" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--status-gold)] text-white shadow-xs">
                          ★ Upsolved
                        </span>
                      )}
                      {p.status === "solved_in_contest" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--status-green)] text-white shadow-xs">
                          ✓ Solved
                        </span>
                      )}
                    </td>

                    {/* Failed Attempts */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-block px-2.5 py-0.5 rounded font-mono font-bold text-xs bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                        {p.failed}
                      </span>
                    </td>

                    {/* Breakdown */}
                    <td className="py-3.5 px-4 text-xs font-mono text-[var(--muted)]">
                      {formatVerdictBreakdown(p.fails)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination (Strictly 20 rows per page, ) */}
      {paged.totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-sm">
          <div className="text-xs text-[var(--muted)]">
            Showing{" "}
            <span className="font-medium text-[var(--text)]">
              {(paged.currentPage - 1) * paged.pageSize + 1}
            </span>{" "}
            to{" "}
            <span className="font-medium text-[var(--text)]">
              {Math.min(paged.currentPage * paged.pageSize, paged.totalCount)}
            </span>{" "}
            of <span className="font-medium text-[var(--text)]">{paged.totalCount}</span> problems
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onPageChange(paged.currentPage - 1)}
              disabled={!hasPrev}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                hasPrev
                  ? "bg-[var(--background)] text-[var(--text)] border-[var(--border)] hover:border-[var(--accent)]"
                  : "opacity-40 cursor-not-allowed bg-[var(--background)] text-[var(--muted)] border-[var(--border)]"
              }`}
            >
              Previous
            </button>

            <span className="text-xs font-medium text-[var(--text)] px-2">
              Page {paged.currentPage} of {paged.totalPages}
            </span>

            <button
              onClick={() => onPageChange(paged.currentPage + 1)}
              disabled={!hasNext}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                hasNext
                  ? "bg-[var(--background)] text-[var(--text)] border-[var(--border)] hover:border-[var(--accent)]"
                  : "opacity-40 cursor-not-allowed bg-[var(--background)] text-[var(--muted)] border-[var(--border)]"
              }`}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
