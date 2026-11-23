"use client";

import React, { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Header, HeaderUser } from "@/components/Header";
import { FiltersSidebar, CustomPreset } from "@/components/FiltersSidebar";
import { ContestRowView } from "@/components/ContestRowView";
import { ProblemsView, ProblemNoteData } from "@/components/ProblemsView";
import dynamic from "next/dynamic";
import { MostFailedView } from "@/components/MostFailedView";

const AnalyticsView = dynamic(
  () => import("@/components/AnalyticsView").then((mod) => mod.AnalyticsView),
  {
    loading: () => (
      <div className="p-8 text-center text-xs text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse">
        Loading analytics charts...
      </div>
    ),
  }
);
import { AnalyzerResponse, ProblemStatus } from "@/lib/providers/codeforces/classify";
import {
  CompactAnalyzerPayload,
  CompactContest,
  CompactProblem,
  fromCompactPayload,
  toCompactPayload,
  mergePhase2IntoCompact,
  Phase2Result,
} from "@/lib/analyzer/compact";
import {
  sortContestRows,
  ContestSortKey,
  UnsolvedMode,
} from "@/lib/analyzer/contest-boxes";
import { parseUrlState, serializeUrlState, AnalyzerUrlState } from "@/lib/analyzer/url-state";
import { flattenAndFilterProblems, AnalyzerFilters, isCompactProblemMatching } from "@/lib/analyzer/filter";
import { sortProblems, ProblemSortField } from "@/lib/analyzer/sort";
import { paginateItems } from "@/lib/analyzer/paginate";
import { getMostFailedProblems, paginateMostFailed } from "@/lib/analyzer/most-failed";
import {
  serializeProblemsToCsv,
  serializeProblemsToJson,
  downloadFile,
} from "@/lib/analyzer/export";

interface AnalyzerClientProps {
  initialCompact?: CompactAnalyzerPayload;
  initialUrlState?: AnalyzerUrlState;
  handle: string;
  isCold?: boolean;
  phase2Promise?: Promise<Phase2Result>;
  currentUser?: HeaderUser | null;
}

function Phase2StreamReceiver({
  promise,
  onResolve,
}: {
  promise: Promise<Phase2Result>;
  onResolve: (res: Phase2Result) => void;
}) {
  const result = React.use(promise);
  useEffect(() => {
    onResolve(result);
  }, [result, onResolve]);
  return null;
}

export function AnalyzerClient({
  initialCompact,
  initialUrlState,
  handle,
  isCold,
  phase2Promise,
  currentUser,
}: AnalyzerClientProps) {
  const searchParams = useSearchParams();

  const [compact, setCompact] = useState<CompactAnalyzerPayload>(() => {
    if (initialCompact) return initialCompact;
    return {
      handle,
      displayHandle: handle,
      rank: null,
      rating: null,
      maxRating: null,
      ageMinutes: 0,
      serverFetchedAt: Date.now(),
      tagDict: [],
      contests: [],
    };
  });

  const [phase2Status, setPhase2Status] = useState<"warm" | "pending" | "loaded" | "failed">(() => {
    if (!isCold) return "warm";
    return initialCompact?.phase2Status || (phase2Promise ? "pending" : "warm");
  });

  const [customPresets, setCustomPresets] = useState<CustomPreset[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, ProblemNoteData>>({});

  useEffect(() => {
    if (!currentUser) return;
    fetch("/api/presets")
      .then((res) => res.json())
      .then((data) => {
        if (data?.presets) setCustomPresets(data.presets);
      })
      .catch(() => {});

    fetch("/api/notes")
      .then((res) => res.json())
      .then((data) => {
        if (data?.notes) {
          const map: Record<string, ProblemNoteData> = {};
          data.notes.forEach(
            (n: { problem_id: string; status: any; note: string | null }) => {
              map[n.problem_id] = { status: n.status, note: n.note };
            }
          );
          setNotesMap(map);
        }
      })
      .catch(() => {});
  }, [currentUser]);

  const handleSavePreset = async (name: string) => {
    const res = await fetch("/api/presets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, filters }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to save preset");
    }
    if (data.preset) {
      setCustomPresets((prev) => [...prev, data.preset]);
    }
  };

  const handleDeletePreset = async (id: number) => {
    const res = await fetch(`/api/presets?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const handleSaveNote = async (
    problemId: string,
    status: "todo" | "done" | "skipped" | null,
    note: string | null
  ) => {
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ problem_id: problemId, status, note }),
    });
    const data = await res.json();
    if (res.ok && data.note) {
      setNotesMap((prev) => ({
        ...prev,
        [problemId]: { status: data.note.status, note: data.note.note },
      }));
    }
  };

  const handlePhase2Resolve = React.useCallback((res: Phase2Result) => {
    if (res.success) {
      setCompact((prev) => mergePhase2IntoCompact(prev, res.data));
      setPhase2Status("loaded");
    } else {
      setPhase2Status("failed");
    }
  }, []);

  const handleRetryPhase2 = React.useCallback(async () => {
    setPhase2Status("pending");
    try {
      const res = await fetch(`/api/cf/${encodeURIComponent(handle)}/phase2`);
      const data: Phase2Result = await res.json();
      if (data.success) {
        setCompact((prev) => mergePhase2IntoCompact(prev, data.data));
        setPhase2Status("loaded");
      } else {
        setPhase2Status("failed");
      }
    } catch {
      setPhase2Status("failed");
    }
  }, [handle]);

  const data: AnalyzerResponse = useMemo(() => fromCompactPayload(compact), [compact]);

  // Single-fetch in-memory state initialized from URL search params
  const [urlState, setUrlState] = useState<AnalyzerUrlState>(() => initialUrlState || parseUrlState(searchParams));
  const lastSyncedUrlRef = React.useRef<string>("");

  // Sync state if external navigation or route change occurs
  useEffect(() => {
    if (typeof window !== "undefined") {
      const currentFull = `/cf/${encodeURIComponent(handle)}${window.location.search}`;
      if (lastSyncedUrlRef.current && lastSyncedUrlRef.current === currentFull) {
        return; // Skip if this URL was generated by our own in-memory updateState
      }
    }
    setUrlState(parseUrlState(searchParams));
  }, [searchParams, handle]);

  // Support browser Back/Forward navigation without server requests
  useEffect(() => {
    const handlePopState = () => {
      const currentParams = new URLSearchParams(window.location.search);
      const newState = parseUrlState(currentParams);
      lastSyncedUrlRef.current = `/cf/${encodeURIComponent(handle)}${window.location.search}`;
      setUrlState(newState);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [handle]);

  // Update in-memory state and URL via history.replaceState (zero server round-trips)
  const updateState = (newState: AnalyzerUrlState) => {
    setUrlState(newState);
    const qs = serializeUrlState(newState);
    const newUrl = `/cf/${encodeURIComponent(handle)}${qs}`;
    lastSyncedUrlRef.current = newUrl;
    window.history.replaceState(null, "", newUrl);
  };

  // Collect all unique tags for the filter sidebar
  const availableTags = useMemo(() => {
    return [...compact.tagDict].sort();
  }, [compact.tagDict]);

  // Construct filters
  const filters: AnalyzerFilters = useMemo(() => {
    return {
      status: urlState.status.length > 0 ? urlState.status : undefined,
      divisions: urlState.div.length > 0 ? urlState.div : undefined,
      ratingMin: urlState.rmin,
      ratingMax: urlState.rmax,
      tags: urlState.tags.length > 0 ? urlState.tags : undefined,
      tagMode: urlState.tagMode,
      exTags: urlState.exTags && urlState.exTags.length > 0 ? urlState.exTags : undefined,
      from: urlState.from,
      to: urlState.to,
      hideSolved: urlState.hide,
    };
  }, [urlState]);

  const hasProblemFilters = Boolean(
    filters.status?.length ||
      filters.ratingMin !== null && filters.ratingMin !== undefined ||
      filters.ratingMax !== null && filters.ratingMax !== undefined ||
      filters.tags?.length ||
      filters.exTags?.length ||
      filters.hideSolved
  );

  const isProblemMatching = useMemo(() => {
    return (p: CompactProblem) => isCompactProblemMatching(p, filters, compact.tagDict);
  }, [filters, compact.tagDict]);

  // Compute filtered & sorted data
  const processedData = useMemo(() => {
    if (urlState.view === "contest") {
      const filtered = compact.contests.filter((c) => {
        if (filters.divisions && filters.divisions.length > 0) {
          if (!c.div || !filters.divisions.includes(c.div)) return false;
        }
        if (filters.from || filters.to) {
          if (!c.date) return false;
          const cDate = c.date.slice(0, 10);
          if (filters.from && cDate < filters.from) return false;
          if (filters.to && cDate > filters.to) return false;
        }
        if (hasProblemFilters) {
          return c.problems.some(isProblemMatching);
        }
        return true;
      });

      const validSortKeys: ContestSortKey[] = [
        "date",
        "division",
        "ratingChange",
        "unsolvedCount",
        "lowestUnsolved",
        "highestUnsolved",
      ];
      const sortKey: ContestSortKey = validSortKeys.includes(urlState.sort as ContestSortKey)
        ? (urlState.sort as ContestSortKey)
        : "date";

      const sorted = sortContestRows(
        filtered,
        sortKey,
        urlState.dir,
        urlState.unsolved || "both",
        hasProblemFilters ? isProblemMatching : undefined
      );

      return {
        contests: sorted,
        problems: [],
        totalCount: sorted.length,
      };
    } else {
      const flat = flattenAndFilterProblems(data.contests, filters);
      const sorted = sortProblems(
        flat,
        (urlState.sort as ProblemSortField) || "rating",
        urlState.dir
      );
      return {
        contests: [],
        problems: sorted,
        totalCount: sorted.length,
      };
    }
  }, [compact.contests, data.contests, filters, hasProblemFilters, isProblemMatching, urlState]);

  // Pagination (20 per page)
  const paginatedContests = useMemo(() => {
    return paginateItems(processedData.contests, urlState.page, 20);
  }, [processedData.contests, urlState.page]);

  const paginatedProblems = useMemo(() => {
    return paginateItems(processedData.problems, urlState.page, 20);
  }, [processedData.problems, urlState.page]);

  // Extract all problems with contest context
  const allProblems = useMemo(() => {
    return flattenAndFilterProblems(data.contests, {});
  }, [data.contests]);

  // Filtered problems for export
  const filteredProblemsToExport = useMemo(() => {
    return flattenAndFilterProblems(data.contests, filters);
  }, [data.contests, filters]);

  const handleExportCsv = () => {
    const csvContent = serializeProblemsToCsv(filteredProblemsToExport);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadFile(csvContent, `cplore-${handle}-problems-${dateStr}.csv`, "text/csv;charset=utf-8;");
  };

  const handleExportJson = () => {
    const meta = {
      handle,
      exportedAt: new Date().toISOString(),
      totalCount: filteredProblemsToExport.length,
      filters: filters as Record<string, unknown>,
    };
    const jsonContent = serializeProblemsToJson(filteredProblemsToExport, meta);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadFile(jsonContent, `cplore-${handle}-problems-${dateStr}.json`, "application/json");
  };

  const mostFailedData = useMemo(() => {
    if (urlState.view !== "failed") return [];
    return getMostFailedProblems(
      data.contests,
      filters,
      urlState.unsolved === "attempted_only"
    );
  }, [data.contests, filters, urlState.unsolved, urlState.view]);

  const paginatedMostFailed = useMemo(() => {
    if (urlState.view !== "failed") return null;
    return paginateMostFailed(mostFailedData, urlState.page, 20);
  }, [mostFailedData, urlState.page, urlState.view]);

  const paginated = urlState.view === "contest" ? paginatedContests : paginatedProblems;

  return (
    <div className="flex-1 flex flex-col">
      <Header
        handle={data.handle}
        displayHandle={data.display}
        profile={data.profile}
        ageMinutes={data.ageMinutes}
        phase2Status={phase2Status}
        onRetryPhase2={handleRetryPhase2}
        isCold={isCold}
        currentUser={currentUser}
      />

      {phase2Promise && phase2Status === "pending" && (
        <React.Suspense fallback={null}>
          <Phase2StreamReceiver promise={phase2Promise} onResolve={handlePhase2Resolve} />
        </React.Suspense>
      )}

      <div className="max-w-7xl mx-auto px-4 py-6 w-full flex-1 flex flex-col">
        {compact.contests.length === 0 ? (
          <div className="p-8 text-center bg-[var(--surface)] border border-[var(--border)] rounded-xl my-auto">
            <h3 className="text-lg font-bold text-[var(--text)]">No Attended Contests Found</h3>
            <p className="mt-2 text-sm text-[var(--muted)] max-w-lg mx-auto">
              Per official rules, only contests with live, virtual, or out-of-competition participation are listed.
              Practice-only submissions do not make a contest attended.
            </p>
            <a
              href="/"
              className="mt-6 inline-block px-4 py-2 bg-[var(--accent)] text-white text-sm font-medium rounded-lg"
            >
              Search Another Handle
            </a>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-6">
            <FiltersSidebar
              filters={filters}
              availableTags={availableTags}
              isLoggedIn={Boolean(currentUser)}
              customPresets={customPresets}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
              onChange={(nextFilters) => {
                updateState({
                  ...urlState,
                  status: nextFilters.status ?? [],
                  div: nextFilters.divisions ?? [],
                  rmin: nextFilters.ratingMin ?? null,
                  rmax: nextFilters.ratingMax ?? null,
                  tags: nextFilters.tags ?? [],
                  tagMode: nextFilters.tagMode ?? "or",
                  exTags: nextFilters.exTags ?? [],
                  from: nextFilters.from ?? null,
                  to: nextFilters.to ?? null,
                  hide: Boolean(nextFilters.hideSolved),
                  page: 1, // Reset page after filtering
                });
              }}
              onClear={() => {
                updateState({
                  ...urlState,
                  status: [],
                  div: [],
                  rmin: null,
                  rmax: null,
                  tags: [],
                  tagMode: "or",
                  exTags: [],
                  from: null,
                  to: null,
                  hide: false,
                  page: 1,
                });
              }}
            />

            <main className="flex-1 flex flex-col gap-4">
              {/* Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-sm">
                {/* View Toggle */}
                <div className="flex items-center gap-1 bg-[var(--background)] p-1 rounded-lg border border-[var(--border)]">
                  <button
                    onClick={() => updateState({ ...urlState, view: "contest", page: 1, sort: "date", dir: "desc" })}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      urlState.view === "contest"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Contests ({compact.contests.length})
                  </button>
                  <button
                    onClick={() => updateState({ ...urlState, view: "problems", page: 1, sort: "rating", dir: "desc" })}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      urlState.view === "problems"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    All Problems
                  </button>
                  <button
                    onClick={() => updateState({ ...urlState, view: "failed", page: 1, sort: "failed", dir: "desc" })}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      urlState.view === "failed"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Most Failed
                  </button>
                  <button
                    onClick={() => updateState({ ...urlState, view: "analytics", page: 1 })}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      urlState.view === "analytics"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Analytics
                  </button>
                </div>

                {/* Flat view sorting controls (only shown when view === problems; contest view has its own toolbar) */}
                <div className="flex items-center gap-3">
                  {urlState.view === "problems" && (
                    <div className="flex items-center gap-3">
                      <label className="text-xs text-[var(--muted)] font-medium">Sort by:</label>
                      <select
                        value={urlState.sort}
                        onChange={(e) => updateState({ ...urlState, sort: e.target.value, page: 1 })}
                        className="bg-[var(--background)] border border-[var(--border)] rounded px-2.5 py-1 text-xs text-[var(--text)] focus:outline-none"
                      >
                        <option value="rating">Problem Rating</option>
                        <option value="date">Contest Date</option>
                        <option value="failed">Failed Submissions</option>
                        <option value="solvedBy">Solved By (Global)</option>
                        <option value="division">Division</option>
                        <option value="index">Problem Index</option>
                        <option
                          value="ratingChange"
                          disabled={phase2Status === "pending" || phase2Status === "failed"}
                        >
                          {phase2Status === "pending"
                            ? "Contest Rating Change (loading...)"
                            : phase2Status === "failed"
                            ? "Contest Rating Change (unavailable)"
                            : "Contest Rating Change"}
                        </option>
                      </select>

                      <button
                        onClick={() =>
                          updateState({
                            ...urlState,
                            dir: urlState.dir === "asc" ? "desc" : "asc",
                            page: 1,
                          })
                        }
                        className="p-1 rounded bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--text)]"
                        title={urlState.dir === "asc" ? "Ascending" : "Descending"}
                      >
                        {urlState.dir === "asc" ? "▲" : "▼"}
                      </button>
                    </div>
                  )}

                  {/* Export Buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleExportCsv}
                      className="px-2.5 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--text)] hover:border-[var(--accent)] transition-colors flex items-center gap-1.5"
                      title="Export filtered problems to CSV"
                    >
                      <span>Export CSV</span>
                    </button>
                    <button
                      onClick={handleExportJson}
                      className="px-2.5 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--text)] hover:border-[var(--accent)] transition-colors flex items-center gap-1.5"
                      title="Export filtered problems to JSON"
                    >
                      <span>Export JSON</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* View Rendering */}
              {urlState.view === "analytics" ? (
                <AnalyticsView
                  contests={data.contests}
                  allProblems={allProblems}
                  ratingHistory={compact.ratingHistory}
                  activity={compact.activity}
                  verdictCounts={compact.verdictCounts}
                  phase2Status={phase2Status}
                  onRetryPhase2={handleRetryPhase2}
                />
              ) : urlState.view === "failed" && paginatedMostFailed ? (
                <MostFailedView
                  paged={paginatedMostFailed}
                  unresolvedOnly={urlState.unsolved === "attempted_only"}
                  onToggleUnresolvedOnly={(val) => {
                    updateState({
                      ...urlState,
                      unsolved: val ? "attempted_only" : "both",
                      page: 1,
                    });
                  }}
                  onPageChange={(p) => updateState({ ...urlState, page: p })}
                />
              ) : paginated.totalCount === 0 ? (
                <div className="p-8 text-center bg-[var(--surface)] border border-[var(--border)] rounded-lg text-sm text-[var(--muted)]">
                  No items match the active filters.
                </div>
              ) : urlState.view === "contest" ? (
                <ContestRowView
                  contests={paginatedContests.items}
                  tagDict={compact.tagDict}
                  sortKey={(urlState.sort as ContestSortKey) || "date"}
                  sortDirection={urlState.dir}
                  unsolvedMode={urlState.unsolved || "both"}
                  onSortChange={(key, dir) => {
                    updateState({ ...urlState, sort: key, dir, page: 1 });
                  }}
                  onUnsolvedModeChange={(mode) => {
                    updateState({ ...urlState, unsolved: mode, page: 1 });
                  }}
                  isProblemDimmed={hasProblemFilters ? (p) => !isProblemMatching(p) : undefined}
                  phase2Status={phase2Status}
                />
              ) : (
                <ProblemsView
                  problems={paginatedProblems.items}
                  notesMap={notesMap}
                  isLoggedIn={Boolean(currentUser)}
                  onSaveNote={handleSaveNote}
                />
              )}

              {/* Pagination Controls (20 per page) - for contest and problems views */}
              {urlState.view !== "failed" && urlState.view !== "analytics" && paginated.totalPages > 1 && (
                <div className="flex items-center justify-between p-4 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-sm mt-4">
                  <span className="text-xs text-[var(--muted)]">
                    Showing {(paginated.currentPage - 1) * 20 + 1}–
                    {Math.min(paginated.currentPage * 20, paginated.totalCount)} of{" "}
                    {paginated.totalCount} {urlState.view === "contest" ? "contests" : "problems"}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      disabled={paginated.currentPage <= 1}
                      onClick={() => updateState({ ...urlState, page: paginated.currentPage - 1 })}
                      className="px-3 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-xs disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-xs font-semibold px-2">
                      Page {paginated.currentPage} of {paginated.totalPages}
                    </span>
                    <button
                      disabled={paginated.currentPage >= paginated.totalPages}
                      onClick={() => updateState({ ...urlState, page: paginated.currentPage + 1 })}
                      className="px-3 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-xs disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </main>
          </div>
        )}
      </div>
    </div>
  );
}
