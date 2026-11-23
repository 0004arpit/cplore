import React from "react";
import { AnalyzerFilters } from "@/lib/analyzer/filter";
import { ProblemStatus } from "@/lib/providers/codeforces/classify";
import { DIVISION_ORDER } from "@/lib/providers/codeforces/division";
import { BUILTIN_PRESETS, getPresetById, presetMatchesFilters } from "@/lib/analyzer/presets";

export interface CustomPreset {
  id: number;
  name: string;
  filters: Partial<AnalyzerFilters>;
}

interface FiltersSidebarProps {
  filters: AnalyzerFilters;
  availableTags: string[];
  onChange: (filters: AnalyzerFilters) => void;
  onClear: () => void;
  isLoggedIn?: boolean;
  customPresets?: CustomPreset[];
  onSavePreset?: (name: string) => Promise<void>;
  onDeletePreset?: (id: number) => Promise<void>;
}

export function FiltersSidebar({
  filters,
  availableTags,
  onChange,
  onClear,
  isLoggedIn = false,
  customPresets = [],
  onSavePreset,
  onDeletePreset,
}: FiltersSidebarProps) {
  const [isSavingPreset, setIsSavingPreset] = React.useState(false);
  const [newPresetName, setNewPresetName] = React.useState("");
  const [selectedCustomId, setSelectedCustomId] = React.useState<number | null>(null);
  const [savingError, setSavingError] = React.useState<string | null>(null);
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

  const toggleExTag = (tag: string) => {
    const current = filters.exTags ?? [];
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];
    onChange({ ...filters, exTags: next.length > 0 ? next : undefined });
  };

  const activePreset = BUILTIN_PRESETS.find((p) => presetMatchesFilters(p, filters));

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

      {/* Filter Presets */}
      <div className="pb-4 border-b border-[var(--border)]">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
            Filter Preset
          </label>
          {selectedCustomId && onDeletePreset && (
            <button
              type="button"
              onClick={async () => {
                await onDeletePreset(selectedCustomId);
                setSelectedCustomId(null);
              }}
              className="text-[11px] text-[var(--status-red)] hover:underline"
            >
              Delete
            </button>
          )}
        </div>
        <div className="space-y-2">
          <select
            value={
              selectedCustomId
                ? `custom-${selectedCustomId}`
                : activePreset?.id || ""
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val.startsWith("custom-")) {
                const id = parseInt(val.replace("custom-", ""), 10);
                const cp = customPresets.find((p) => p.id === id);
                if (cp) {
                  setSelectedCustomId(id);
                  onChange({
                    status: cp.filters.status,
                    divisions: cp.filters.divisions,
                    ratingMin:
                      cp.filters.ratingMin !== undefined
                        ? cp.filters.ratingMin
                        : null,
                    ratingMax:
                      cp.filters.ratingMax !== undefined
                        ? cp.filters.ratingMax
                        : null,
                    tags: cp.filters.tags,
                    tagMode: cp.filters.tagMode,
                    exTags: cp.filters.exTags,
                    from: cp.filters.from ?? null,
                    to: cp.filters.to ?? null,
                    hideSolved: cp.filters.hideSolved ?? false,
                  });
                }
              } else {
                setSelectedCustomId(null);
                const p = getPresetById(val);
                if (p) {
                  onChange({
                    status: p.filters.status,
                    divisions: p.filters.divisions,
                    ratingMin:
                      p.filters.ratingMin !== undefined
                        ? p.filters.ratingMin
                        : null,
                    ratingMax:
                      p.filters.ratingMax !== undefined
                        ? p.filters.ratingMax
                        : null,
                    tags: p.filters.tags,
                    tagMode: p.filters.tagMode,
                    exTags: p.filters.exTags,
                    from: p.filters.from ?? null,
                    to: p.filters.to ?? null,
                    hideSolved: p.filters.hideSolved ?? false,
                  });
                }
              }
            }}
            className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs text-[var(--text)] focus:outline-none"
          >
            <option value="">Custom / None</option>
            <optgroup label="Built-in Presets">
              {BUILTIN_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            {customPresets.length > 0 && (
              <optgroup label="My Saved Presets">
                {customPresets.map((cp) => (
                  <option key={`custom-${cp.id}`} value={`custom-${cp.id}`}>
                    {cp.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {isLoggedIn ? (
            isSavingPreset ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newPresetName.trim() || !onSavePreset) return;
                  setSavingError(null);
                  try {
                    await onSavePreset(newPresetName.trim());
                    setIsSavingPreset(false);
                    setNewPresetName("");
                  } catch (err: unknown) {
                    if (err instanceof Error) {
                      setSavingError(err.message);
                    } else {
                      setSavingError("Failed to save preset");
                    }
                  }
                }}
                className="space-y-1.5 pt-1"
              >
                <input
                  type="text"
                  placeholder="Preset name (e.g. Div2 Graphs)"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  maxLength={60}
                  className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  autoFocus
                />
                {savingError && (
                  <p className="text-[10px] text-[var(--status-red)]">
                    {savingError}
                  </p>
                )}
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    className="flex-1 px-2 py-1 text-xs font-semibold rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSavingPreset(false);
                      setSavingError(null);
                    }}
                    className="px-2 py-1 text-xs rounded border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setIsSavingPreset(true)}
                className="w-full px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--background)] hover:border-[var(--accent)] text-[var(--text)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <span>Save Current Filters</span>
              </button>
            )
          ) : (
            <div>
              <button
                type="button"
                disabled
                title="Sign in to save custom presets"
                className="w-full px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--background)] text-[var(--muted)] opacity-60 cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <span>Save Preset</span>
              </button>
              <p className="text-[10px] text-[var(--muted)] leading-tight mt-1">
                Sign in to save custom presets
              </p>
            </div>
          )}
        </div>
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

      {/* Date Range Filter */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
            Date Range
          </label>
          {(filters.from || filters.to) && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, from: undefined, to: undefined })}
              className="text-[11px] text-[var(--accent)] hover:underline"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[var(--muted)] w-8">From</span>
            <input
              type="date"
              value={filters.from ?? ""}
              onChange={(e) => onChange({ ...filters, from: e.target.value || undefined })}
              className="w-full px-2 py-1 text-xs bg-[var(--background)] border border-[var(--border)] rounded text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[var(--muted)] w-8">To</span>
            <input
              type="date"
              value={filters.to ?? ""}
              onChange={(e) => onChange({ ...filters, to: e.target.value || undefined })}
              className="w-full px-2 py-1 text-xs bg-[var(--background)] border border-[var(--border)] rounded text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </div>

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

      {/* Included Tags Filter */}
      {availableTags.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
              Tags
            </label>
            {/* Tag Mode Toggle */}
            <div className="flex items-center rounded border border-[var(--border)] overflow-hidden text-[10px]">
              <button
                type="button"
                onClick={() => onChange({ ...filters, tagMode: "or" })}
                className={`px-1.5 py-0.5 font-medium transition-colors ${
                  (filters.tagMode ?? "or") === "or"
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--background)] text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                ANY (OR)
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...filters, tagMode: "and" })}
                className={`px-1.5 py-0.5 font-medium transition-colors ${
                  filters.tagMode === "and"
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--background)] text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                ALL (AND)
              </button>
            </div>
          </div>
          <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1 pr-1">
            {availableTags.map((tag) => {
              const isSelected = filters.tags?.includes(tag);
              const isExcluded = filters.exTags?.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  disabled={isExcluded}
                  onClick={() => toggleTag(tag)}
                  className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                    isSelected
                      ? "bg-[var(--accent)] text-white border-transparent"
                      : isExcluded
                      ? "opacity-30 cursor-not-allowed bg-[var(--background)] text-[var(--muted)] border-[var(--border)]"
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

      {/* Excluded Tags Filter */}
      {availableTags.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
              Excluded Tags (NOT)
            </label>
            {filters.exTags && filters.exTags.length > 0 && (
              <button
                type="button"
                onClick={() => onChange({ ...filters, exTags: undefined })}
                className="text-[11px] text-[var(--accent)] hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1 pr-1">
            {availableTags.map((tag) => {
              const isExcluded = filters.exTags?.includes(tag);
              return (
                <button
                  key={`ex-${tag}`}
                  type="button"
                  onClick={() => toggleExTag(tag)}
                  className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                    isExcluded
                      ? "bg-[var(--status-red)] text-white border-transparent"
                      : "bg-[var(--background)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]"
                  }`}
                >
                  ✕ {tag}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}

