import React from "react";
import { CompactProblem } from "@/lib/analyzer/compact";
import { formatNumber } from "@/lib/format";

interface ProblemBoxProps {
  problem: CompactProblem;
  contestId: string;
  tagDict: string[];
  isSubversion?: boolean;
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;
  isDimmed?: boolean;
}

const STATUS_CONFIG: Record<
  0 | 1 | 2 | 3,
  {
    label: string;
    glyph: string;
    colorClasses: string;
  }
> = {
  3: {
    label: "Solved in Contest",
    glyph: "✓",
    colorClasses:
      "bg-green-100 border-green-500 text-green-700 dark:bg-green-950 dark:border-green-600 dark:text-green-400",
  },
  2: {
    label: "Upsolved",
    glyph: "↑",
    colorClasses:
      "bg-yellow-100 border-yellow-500 text-yellow-700 dark:bg-amber-950 dark:border-yellow-600 dark:text-yellow-300",
  },
  1: {
    label: "Attempted",
    glyph: "✗",
    colorClasses:
      "bg-red-100 border-red-500 text-red-700 dark:bg-red-950 dark:border-red-600 dark:text-red-400",
  },
  0: {
    label: "Never Attempted",
    glyph: "·",
    colorClasses:
      "bg-sky-100 border-sky-600 text-sky-700 dark:bg-sky-950 dark:border-sky-600 dark:text-sky-400",
  },
};

export function ProblemBox({
  problem,
  contestId,
  tagDict,
  isSubversion = false,
  isFirstInGroup = false,
  isLastInGroup = false,
  isDimmed = false,
}: ProblemBoxProps) {
  const cfContestNum = contestId.replace(/^cf:/, "");
  const problemUrl = `https://codeforces.com/contest/${encodeURIComponent(cfContestNum)}/problem/${encodeURIComponent(problem.i)}`;
  const statusInfo = STATUS_CONFIG[problem.s];

  // Border radius based on sub-version joining
  let roundingClasses = "rounded-md";
  if (isSubversion) {
    if (isFirstInGroup) {
      roundingClasses = "rounded-l-md rounded-r-none border-r-0";
    } else if (isLastInGroup) {
      roundingClasses = "rounded-r-md rounded-l-none";
    } else {
      roundingClasses = "rounded-none border-r-0";
    }
  }

  const dimClasses = isDimmed
    ? "opacity-30 grayscale hover:opacity-100 hover:grayscale-0 focus-within:opacity-100 focus-within:grayscale-0 transition-opacity"
    : "transition-transform hover:scale-105";

  const modeBadge =
    problem.m === "C" ? "Live" : problem.m === "V" ? "Virtual" : problem.m === "O" ? "Out of Comp" : null;

  const tags = (problem.tags || []).map((idx) => tagDict[idx]).filter(Boolean);

  return (
    <div className={`relative group inline-block ${dimClasses}`}>
      <a
        href={problemUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-haspopup="dialog"
        aria-label={`Problem ${problem.i}: ${problem.r ? problem.r + " rating" : "unrated"}, ${statusInfo.label}`}
        data-problem-index={problem.i}
        data-problem-status={problem.s}
        className={`w-11 h-[52px] flex flex-col justify-between items-center p-1 border text-center select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${roundingClasses} ${statusInfo.colorClasses}`}
      >
        {/* Top row: Glyph & Failed counter */}
        <div className="w-full flex items-center justify-between text-[10px] leading-none px-0.5 font-bold">
          <span className="text-xs">{statusInfo.glyph}</span>
          {problem.f && problem.f > 0 ? (
            <span
              className="text-[9px] px-1 rounded-sm bg-red-600 text-white font-extrabold"
              title={`${problem.f} failed attempts`}
            >
              x{problem.f}
            </span>
          ) : (
            <span />
          )}
        </div>

        {/* Center: Problem Index */}
        <div className="text-xs font-black tracking-tight leading-none">{problem.i}</div>

        {/* Bottom: Rating */}
        <div className="text-[9px] font-semibold tracking-tighter leading-none opacity-90">
          {problem.r !== null ? problem.r : "—"}
        </div>
      </a>

      {/* Accessible Hover / Focus Popover */}
      <div
        role="dialog"
        aria-label={`Details for problem ${problem.i}`}
        className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-all duration-150 absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] rounded-lg shadow-xl text-xs pointer-events-none"
      >
        <div className="font-bold text-sm text-[var(--text)] leading-tight mb-1">
          {problem.i}. {problem.n}
        </div>

        <div className="flex items-center gap-2 mb-2 text-[var(--muted)]">
          <span>Rating: <strong className="text-[var(--text)]">{problem.r ?? "Unrated"}</strong></span>
          <span>•</span>
          <span>{formatNumber(problem.sb)} solvers</span>
        </div>

        <div className="border-t border-[var(--border)] pt-2 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Status:</span>
            <span className="font-semibold">
              {statusInfo.label} {modeBadge ? `(${modeBadge})` : ""}
            </span>
          </div>

          {problem.t !== undefined && problem.t !== null && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">Solve Time:</span>
              <span>
                {Math.floor(problem.t / 60)}m {String(problem.t % 60).padStart(2, "0")}s
              </span>
            </div>
          )}

          {problem.a !== undefined && problem.a > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">Attempts:</span>
              <span>
                {problem.a} total {problem.f ? `(${problem.f} failed)` : ""}
              </span>
            </div>
          )}

          {problem.fb && Object.keys(problem.fb).length > 0 && (
            <div className="text-[10px] text-[var(--muted)] mt-1">
              Fails:{" "}
              {Object.entries(problem.fb)
                .map(([k, v]) => `${v} ${k}`)
                .join(", ")}
            </div>
          )}
        </div>

        {tags.length > 0 && (
          <div className="border-t border-[var(--border)] pt-2 mt-2 flex flex-wrap gap-1">
            {tags.map((t) => (
              <span
                key={t}
                className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--border)] text-[var(--muted)]"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 text-[10px] text-[var(--accent)] font-medium text-right">
          Click box to view on Codeforces ↗
        </div>
      </div>
    </div>
  );
}
