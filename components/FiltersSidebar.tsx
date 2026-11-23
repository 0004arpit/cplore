import React from "react";
import { AnalyzerFilters } from "@/lib/analyzer/filter";
import { ProblemStatus } from "@/lib/providers/codeforces/classify";
import { DIVISION_ORDER } from "@/lib/providers/codeforces/division";

interface FiltersSidebarProps {
  filters: AnalyzerFilters;
  availableTags: string[];
  onChange: (filters: AnalyzerFilters) => void;
  onClear: () => void;
}

export function FiltersSidebar({
  filters,
  availableTags,
  onChange,
  onClear,
}: FiltersSidebarProps) {
  const toggleStatus = (st: ProblemStatus) => {
    const current = filters.status ?? [];
    const next = current.includes(st)
      ? current.filter((s) => s !== st)
      : [...current, st];
    onChange({ ...filters, status: next.length > 0 ? next : undefined });
  };

  const toggleDivision = (div: string) => {
    const current = filters.divisions ?? [];
    const next = current.includes(div)
      ? current.filter((d) => d !== div)
      : [...current, div];
    onChange({ ...filters, divisions: next.length > 0 ? next : undefined });
  };

  const toggleTag = (tag: string) => {
    const current = filters.tags ?? [];
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];
    onChange({ ...filters, tags: next.length > 0 ? next : undefined });
  };

  return (
    <aside className="w-full md:w-64 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5 flex flex-col gap-6 text-sm">
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
        <h2 className="font-semibold text-[var(--text)]">Filters</h2>
        <button
          onClick={onClear}
          className="text-xs text-[var(--accent)] hover:underline"
        >
          Reset
        </button>
      </div>

      {/* Hide Solved */}
      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(filters.hideSolved)}
          onChange={(e) => onChange({ ...filters, hideSolved: e.target.checked })}
          className="rounded border-[var(--border)] text-[var(--accent)] focus:ring-[var(--accent)]"
        />
        <span className="text-[var(--text)] font-medium">Hide Solved</span>
      </label>

      {/* Status Filter */}
      <div>
        <label className="block text-xs font-semibold text-[var(--muted)] mb-2 uppercase tracking-wider">
          Status
        </label>
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleStatus("solved_in_contest")}
            className={`flex items-center justify-between px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              filters.status?.includes("solved_in_contest")
                ? "bg-[var(--status-green)] text-white border-transparent"
                : "bg-transparent text-[var(--text)] border-[var(--border)] hover:bg-[var(--border)]"
            }`}
          >
            <span>✓ Solved (Contest)</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-green)]"></span>
          </button>

          <button
            type="button"
            onClick={() => toggleStatus("upsolved")}
            className={`flex items-center justify-between px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              filters.status?.includes("upsolved")
                ? "bg-[var(--status-gold)] text-white border-transparent"
                : "bg-transparent text-[var(--text)] border-[var(--border)] hover:bg-[var(--border)]"
            }`}
          >
            <span>★ Upsolved (Practice)</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-gold)]"></span>
          </button>

          <button
            type="button"
            onClick={() => toggleStatus("attempted")}
            className={`flex items-center justify-between px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              filters.status?.includes("attempted")
                ? "bg-[var(--status-red)] text-white border-transparent"
                : "bg-transparent text-[var(--text)] border-[var(--border)] hover:bg-[var(--border)]"
            }`}
          >
            <span>✕ Attempted (Unsolved)</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-red)]"></span>
          </button>

          <button
            type="button"
            onClick={() => toggleStatus("never")}
            className={`flex items-center justify-between px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              filters.status?.includes("never")
                ? "bg-[var(--status-sky)] text-white border-transparent"
                : "bg-transparent text-[var(--text)] border-[var(--border)] hover:bg-[var(--border)]"
            }`}
          >
            <span>○ Never Attempted</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-sky)]"></span>
          </button>
        </div>
      </div>

      {/* Rating Range */}
      <div>
        <label className="block text-xs font-semibold text-[var(--muted)] mb-2 uppercase tracking-wider">
          Rating Range
        </label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            placeholder="Min"
            value={filters.ratingMin ?? ""}
            onChange={(e) =>
              onChange({
                ...filters,
                ratingMin: e.target.value ? parseInt(e.target.value, 10) : null,
              })
            }
            className="w-full px-2.5 py-1.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          />
          <span className="text-[var(--muted)]">-</span>
          <input
            type="number"
            placeholder="Max"
            value={filters.ratingMax ?? ""}
            onChange={(e) =>
              onChange({
                ...filters,
                ratingMax: e.target.value ? parseInt(e.target.value, 10) : null,
              })
            }
            className="w-full px-2.5 py-1.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Division Filter */}
      <div>
        <label className="block text-xs font-semibold text-[var(--muted)] mb-2 uppercase tracking-wider">
          Division
        </label>
        <div className="flex flex-wrap gap-1.5">
          {DIVISION_ORDER.map((div) => {
            const isSelected = filters.divisions?.includes(div);
            return (
              <button
                key={div}
                type="button"
                onClick={() => toggleDivision(div)}
                className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                  isSelected
                    ? "bg-[var(--accent)] text-white border-transparent"
                    : "bg-[var(--background)] text-[var(--text)] border-[var(--border)] hover:border-[var(--muted)]"
                }`}
              >
                {div}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tags Filter (OR) */}
      {availableTags.length > 0 && (
        <div>
          <label className="block text-xs font-semibold text-[var(--muted)] mb-2 uppercase tracking-wider">
            Tags (OR)
          </label>
          <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1 pr-1">
            {availableTags.map((tag) => {
              const isSelected = filters.tags?.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                    isSelected
                      ? "bg-[var(--accent)] text-white border-transparent"
                      : "bg-[var(--background)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}

