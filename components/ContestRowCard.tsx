import React from "react";
import { CompactContest, CompactProblem } from "@/lib/analyzer/compact";
import { ProblemBox } from "./ProblemBox";
import {
  groupProblemsBySubversion,
  computeContestUnsolvedKeys,
  UnsolvedMode,
} from "@/lib/analyzer/contest-boxes";
import { formatDateUtc } from "@/lib/format";

interface ContestRowCardProps {
  contest: CompactContest;
  tagDict: string[];
  unsolvedMode: UnsolvedMode;
  isProblemDimmed?: (p: CompactProblem) => boolean;
}

export function ContestRowCard({
  contest,
  tagDict,
  unsolvedMode,
  isProblemDimmed,
}: ContestRowCardProps) {
  const cfContestNum = contest.id.replace(/^cf:/, "");
  const contestUrl = `https://codeforces.com/contest/${encodeURIComponent(cfContestNum)}`;

  const problemGroups = groupProblemsBySubversion(contest.problems);
  const keys = computeContestUnsolvedKeys(contest, unsolvedMode);

  return (
    <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-lg shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-[var(--accent)] transition-colors">
      {/* Left Column: Metadata */}
      <div className="flex-1 min-w-[260px] max-w-sm space-y-1.5">
        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span>{formatDateUtc(contest.date)}</span>
          <span>•</span>
          <span className="font-medium text-[var(--text)]">{contest.div || "Other"}</span>
          {contest.modes && contest.modes.length > 0 && (
            <div className="flex items-center gap-1">
              {contest.modes.map((m) => (
                <span
                  key={m}
                  className="px-1 py-0.2 rounded text-[10px] font-bold bg-[var(--border)] text-[var(--text)]"
                  title={m === "L" ? "Live" : m === "V" ? "Virtual" : "Out of Competition"}
                >
                  {m}
                </span>
              ))}
            </div>
          )}
        </div>

        <h3 className="text-base font-bold text-[var(--text)] leading-snug">
          <a
            href={contestUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--accent)] hover:underline inline-flex items-center gap-1"
          >
            {contest.name}
            <span className="text-xs text-[var(--muted)]">↗</span>
          </a>
        </h3>

        <div className="flex items-center gap-3 text-xs">
          {contest.delta !== null && contest.delta !== undefined ? (
            <span
              className={`font-bold ${
                contest.delta > 0
                  ? "text-green-600 dark:text-green-400"
                  : contest.delta < 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-[var(--muted)]"
              }`}
            >
              {contest.delta > 0 ? `+${contest.delta}` : contest.delta}
            </span>
          ) : (
            <span className="text-[var(--muted)] font-medium" title="Rating change pending / unavailable">
              —
            </span>
          )}

          <span className="text-[var(--muted)]">
            Solved: <strong className="text-[var(--text)]">{contest.sa}</strong> / {contest.tot}
          </span>

          <span className="text-[var(--muted)]">
            Unsolved: <strong className="text-[var(--text)]">{keys.unsolvedCount}</strong>
          </span>
        </div>
      </div>

      {/* Right Column: Problem Boxes Container */}
      <div className="flex-1 flex flex-wrap items-center gap-1.5 justify-start md:justify-end">
        {problemGroups.map((group, gIdx) => {
          if (group.isSubversion && group.problems.length > 1) {
            return (
              <div
                key={`group-${gIdx}-${group.baseLetter}`}
                className="inline-flex items-center rounded-md p-0.5 bg-[var(--background)] ring-1 ring-[var(--border)] shadow-xs"
                title={`Subversion family: ${group.baseLetter}`}
              >
                {group.problems.map((p, pIdx) => (
                  <ProblemBox
                    key={p.i}
                    problem={p}
                    contestId={contest.id}
                    tagDict={tagDict}
                    isSubversion={true}
                    isFirstInGroup={pIdx === 0}
                    isLastInGroup={pIdx === group.problems.length - 1}
                    isDimmed={isProblemDimmed ? isProblemDimmed(p) : false}
                  />
                ))}
              </div>
            );
          }

          const standaloneProblem = group.problems[0];
          return (
            <ProblemBox
              key={standaloneProblem.i}
              problem={standaloneProblem}
              contestId={contest.id}
              tagDict={tagDict}
              isSubversion={false}
              isDimmed={isProblemDimmed ? isProblemDimmed(standaloneProblem) : false}
            />
          );
        })}
      </div>
    </div>
  );
}

