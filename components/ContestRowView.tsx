import React from "react";
import { CompactContest, CompactProblem } from "@/lib/analyzer/compact";
import { ContestRowCard } from "./ContestRowCard";
import { ContestSortKey, UnsolvedMode } from "@/lib/analyzer/contest-boxes";

interface ContestRowViewProps {
  contests: CompactContest[];
  tagDict: string[];
  sortKey: ContestSortKey;
  sortDirection: "asc" | "desc";
  unsolvedMode: UnsolvedMode;
  onSortChange: (key: ContestSortKey, dir: "asc" | "desc") => void;
  onUnsolvedModeChange: (mode: UnsolvedMode) => void;
  isProblemDimmed?: (p: CompactProblem) => boolean;
  phase2Status?: "warm" | "pending" | "loaded" | "failed";
}

const SORT_OPTIONS: { key: ContestSortKey; label: string; defaultDir: "asc" | "desc" }[] = [
  { key: "date", label: "Date", defaultDir: "desc" },
  { key: "division", label: "Division", defaultDir: "asc" },
  { key: "ratingChange", label: "Rating Change", defaultDir: "desc" },
  { key: "unsolvedCount", label: "Unsolved Count", defaultDir: "desc" },
  { key: "lowestUnsolved", label: "Lowest Unsolved", defaultDir: "asc" },
  { key: "highestUnsolved", label: "Highest Unsolved", defaultDir: "desc" },
];

export function ContestRowView({
  contests,
  tagDict,
  sortKey,
  sortDirection,
  unsolvedMode,
  onSortChange,
  onUnsolvedModeChange,
  isProblemDimmed,
  phase2Status,
}: ContestRowViewProps) {
  const handleSortSelect = (key: ContestSortKey) => {
    if (key === sortKey) {
      // Toggle direction
      onSortChange(key, sortDirection === "asc" ? "desc" : "asc");
    } else {
      const opt = SORT_OPTIONS.find((o) => o.key === key);
      onSortChange(key, opt?.defaultDir || "desc");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* View Toolbar: Sort Controls & Unsolved Counts Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-xs">
        {/* Sort Field & Direction */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--muted)]">Sort by:</span>
          <div className="flex flex-wrap items-center gap-1">
            {SORT_OPTIONS.map((opt) => {
              const isRatingChange = opt.key === "ratingChange";
              const isPending = isRatingChange && phase2Status === "pending";
              const isFailed = isRatingChange && phase2Status === "failed";
              const isDisabled = isPending || isFailed;

              const active = sortKey === opt.key;
              const displayLabel = isPending
                ? "Rating Change (loading...)"
                : isFailed
                ? "Rating Change (unavailable)"
                : opt.label;

              return (
                <button
                  key={opt.key}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => !isDisabled && handleSortSelect(opt.key)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors ${
                    isDisabled
                      ? "bg-[var(--background)] text-[var(--muted)] opacity-50 cursor-not-allowed"
                      : active
                      ? "bg-[var(--accent)] text-white shadow-xs"
                      : "bg-[var(--background)] text-[var(--text)] hover:bg-[var(--border)]"
                  }`}
                >
                  {displayLabel}
                  {active && !isDisabled && (sortDirection === "asc" ? " ↑" : " ↓")}
                </button>
              );
            })}
          </div>
        </div>

        {/* Unsolved Mode Toggle */}
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--muted)]">Unsolved:</span>
          <div className="inline-flex rounded-md p-0.5 bg-[var(--background)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => onUnsolvedModeChange("both")}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                unsolvedMode === "both"
                  ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => onUnsolvedModeChange("attempted_only")}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                unsolvedMode === "attempted_only"
                  ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              Attempted Only
            </button>
            <button
              type="button"
              onClick={() => onUnsolvedModeChange("never_only")}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                unsolvedMode === "never_only"
                  ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              Never Only
            </button>
          </div>
        </div>
      </div>

      {/* Contests Row List */}
      {contests.length === 0 ? (
        <div className="p-8 text-center bg-[var(--surface)] border border-[var(--border)] rounded-lg text-[var(--muted)]">
          No contests match the selected filters.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {contests.map((c) => (
            <ContestRowCard
              key={c.id}
              contest={c}
              tagDict={tagDict}
              unsolvedMode={unsolvedMode}
              isProblemDimmed={isProblemDimmed}
            />
          ))}
        </div>
      )}
    </div>
  );
}

