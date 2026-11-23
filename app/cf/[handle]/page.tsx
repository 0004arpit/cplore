"use client";

import React, { useEffect, useState, useMemo, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { FiltersSidebar } from "@/components/FiltersSidebar";
import { ContestView } from "@/components/ContestView";
import { ProblemsView } from "@/components/ProblemsView";
import { AnalyzerResponse } from "@/lib/providers/codeforces/classify";
import { parseUrlState, serializeUrlState, AnalyzerUrlState } from "@/lib/analyzer/url-state";
import { filterContests, flattenAndFilterProblems, AnalyzerFilters } from "@/lib/analyzer/filter";
import { sortContests, sortProblems, ContestSortField, ProblemSortField } from "@/lib/analyzer/sort";
import { paginateItems } from "@/lib/analyzer/paginate";

export default function AnalyzerPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState<AnalyzerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");

  // Parse state from URL
  const urlState: AnalyzerUrlState = useMemo(() => {
    return parseUrlState(searchParams);
  }, [searchParams]);

  useEffect(() => {
    let isCancelled = false;
    setLoading(true);
    setErrorStatus(null);

    fetch(`/api/cf/${encodeURIComponent(handle)}`)
      .then(async (res) => {
        if (!res.ok) {
          setErrorStatus(res.status);
          const body = await res.json().catch(() => ({}));
          setErrorMessage(body.message || "An error occurred.");
          setLoading(false);
          return null;
        }
        return res.json();
      })
      .then((json: AnalyzerResponse | null) => {
        if (!isCancelled && json) {
          setData(json);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!isCancelled) {
          setErrorStatus(500);
          setErrorMessage("Something went wrong. Please try again later.");
          setLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [handle]);

  const updateState = (newState: AnalyzerUrlState) => {
    const qs = serializeUrlState(newState);
    router.push(`/cf/${encodeURIComponent(handle)}${qs}`, { scroll: false });
  };

  // Collect all unique tags for the filter sidebar
  const availableTags = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    for (const c of data.contests) {
      for (const p of c.problems) {
        for (const t of p.tags) {
          set.add(t);
        }
      }
    }
    return Array.from(set).sort();
  }, [data]);

  // Construct filters
  const filters: AnalyzerFilters = useMemo(() => {
    return {
      status: urlState.status.length > 0 ? urlState.status : undefined,
      divisions: urlState.div.length > 0 ? urlState.div : undefined,
      ratingMin: urlState.rmin,
      ratingMax: urlState.rmax,
      tags: urlState.tags.length > 0 ? urlState.tags : undefined,
      hideSolved: urlState.hide,
    };
  }, [urlState]);

  // Compute filtered & sorted data
  const processedData = useMemo(() => {
    if (!data) return { contests: [], problems: [], totalCount: 0 };

    if (urlState.view === "contest") {
      const filtered = filterContests(data.contests, filters);
      const sorted = sortContests(
        filtered,
        (urlState.sort as ContestSortField) || "date",
        urlState.dir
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
  }, [data, filters, urlState.view, urlState.sort, urlState.dir]);

  // Pagination (20 per page)
  const paginatedContests = useMemo(() => {
    return paginateItems(processedData.contests, urlState.page, 20);
  }, [processedData.contests, urlState.page]);

  const paginatedProblems = useMemo(() => {
    return paginateItems(processedData.problems, urlState.page, 20);
  }, [processedData.problems, urlState.page]);

  const paginated = urlState.view === "contest" ? paginatedContests : paginatedProblems;

  if (loading) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="h-20 bg-[var(--surface)] border-b border-[var(--border)] animate-pulse" />
        <div className="max-w-7xl mx-auto px-4 py-8 w-full flex flex-col gap-6">
          <div className="p-4 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--muted)]">
            Fetching profile and submissions from Codeforces... First lookup takes a few seconds.
          </div>
          <div className="flex flex-col md:flex-row gap-6">
            <div className="w-full md:w-64 h-96 bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse" />
            <div className="flex-1 flex flex-col gap-4">
              <div className="h-16 bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse" />
              <div className="h-64 bg-[var(--surface)] border border-[var(--border)] rounded-lg animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (errorStatus === 404) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-2xl font-bold text-[var(--text)]">User Not Found</h2>
        <p className="mt-2 text-sm text-[var(--muted)] max-w-md">
          Codeforces handle &quot;{handle}&quot; was not found. Please verify spelling.
        </p>
        <a
          href="/"
          className="mt-6 px-4 py-2 bg-[var(--accent)] text-white text-sm font-medium rounded-lg"
        >
          Search Again
        </a>
      </div>
    );
  }

  if (errorStatus === 503) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-2xl font-bold text-[var(--text)]">Codeforces Unavailable</h2>
        <p className="mt-2 text-sm text-[var(--muted)] max-w-md">
          {errorMessage || "Codeforces is not responding. Try again in a few minutes."}
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-6 px-4 py-2 bg-[var(--accent)] text-white text-sm font-medium rounded-lg"
        >
          Retry
        </button>
      </div>
    );
  }

  if (errorStatus || !data) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-2xl font-bold text-[var(--text)]">Something went wrong</h2>
        <p className="mt-2 text-sm text-[var(--muted)] max-w-md">
          {errorMessage || "Something went wrong. Please try again later."}
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-6 px-4 py-2 bg-[var(--accent)] text-white text-sm font-medium rounded-lg"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col">
      <Header
        handle={data.handle}
        displayHandle={data.display}
        profile={data.profile}
        ageMinutes={data.ageMinutes}
      />

      <div className="max-w-7xl mx-auto px-4 py-6 w-full flex-1 flex flex-col">
        {data.contests.length === 0 ? (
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
              onChange={(nextFilters) => {
                updateState({
                  ...urlState,
                  status: nextFilters.status ?? [],
                  div: nextFilters.divisions ?? [],
                  rmin: nextFilters.ratingMin ?? null,
                  rmax: nextFilters.ratingMax ?? null,
                  tags: nextFilters.tags ?? [],
                  hide: Boolean(nextFilters.hideSolved),
                  page: 1, // Recompute pages after filtering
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
                    onClick={() => updateState({ ...urlState, view: "contest", page: 1 })}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      urlState.view === "contest"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    By Contest ({data.contests.length})
                  </button>
                  <button
                    onClick={() => updateState({ ...urlState, view: "problems", page: 1 })}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      urlState.view === "problems"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    All Problems
                  </button>
                </div>

                {/* Sort Controls */}
                <div className="flex items-center gap-3">
                  <label className="text-xs text-[var(--muted)] font-medium">Sort by:</label>
                  <select
                    value={urlState.sort}
                    onChange={(e) => updateState({ ...urlState, sort: e.target.value, page: 1 })}
                    className="bg-[var(--background)] border border-[var(--border)] rounded px-2.5 py-1 text-xs text-[var(--text)] focus:outline-none"
                  >
                    {urlState.view === "contest" ? (
                      <>
                        <option value="date">Contest Date</option>
                        <option value="division">Division</option>
                        <option value="ratingChange">Rating Change</option>
                      </>
                    ) : (
                      <>
                        <option value="rating">Problem Rating</option>
                        <option value="date">Contest Date</option>
                        <option value="failed">Failed Submissions</option>
                        <option value="solvedBy">Solved By (Global)</option>
                        <option value="division">Division</option>
                        <option value="index">Problem Index</option>
                        <option value="ratingChange">Contest Rating Change</option>
                      </>
                    )}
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
              </div>

              {/* View Rendering */}
              {paginated.totalCount === 0 ? (
                <div className="p-8 text-center bg-[var(--surface)] border border-[var(--border)] rounded-lg text-sm text-[var(--muted)]">
                  No items match the active filters.
                </div>
              ) : urlState.view === "contest" ? (
                <ContestView contests={paginatedContests.items} />
              ) : (
                <ProblemsView problems={paginatedProblems.items} />
              )}

              {/* Pagination Controls (20 per page) */}
              {paginated.totalPages > 1 && (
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
