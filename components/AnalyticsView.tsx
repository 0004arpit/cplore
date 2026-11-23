"use client";

import React, { useMemo } from "react";
import { ResponseContest } from "../lib/providers/codeforces/classify";
import { CompactRatingPoint } from "../lib/analyzer/compact";
import { ProblemWithContestContext } from "../lib/analyzer/sort";
import {
  computeRatingSeries,
  computeRatingHistogram,
  computeTagStrength,
  computeVerdictBreakdown,
  computeActivityHeatmap,
  computePositionPerformance,
  RatingBucket,
  TagStrength,
} from "../lib/analyzer/analytics";

export interface AnalyticsViewProps {
  contests: ResponseContest[];
  allProblems: ProblemWithContestContext[];
  ratingHistory?: CompactRatingPoint[];
  activity?: Record<string, number>;
  verdictCounts?: Record<string, number>;
  phase2Status: "pending" | "loaded" | "failed" | "warm";
  onRetryPhase2?: () => void;
}

function formatSolveTime(sec: number | null): string {
  if (sec === null || sec === undefined) return "—";
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

export function AnalyticsView({
  contests,
  allProblems,
  ratingHistory,
  activity,
  verdictCounts,
  phase2Status,
  onRetryPhase2,
}: AnalyticsViewProps) {
  // 1. Rating Series
  const ratingSeries = useMemo(() => computeRatingSeries(ratingHistory), [ratingHistory]);

  // 2. Rating Histogram
  const ratingHistogram = useMemo(() => computeRatingHistogram(allProblems), [allProblems]);

  // Filter histogram to active range for cleaner display
  const activeRatingBuckets = useMemo(() => {
    const populated = ratingHistogram.filter(
      (b) => b.totalSolved > 0 || b.attempted > 0
    );
    if (populated.length === 0) return ratingHistogram.slice(0, 15);
    return ratingHistogram.filter((b) => {
      if (b.rating === "Unrated") return b.totalSolved > 0 || b.attempted > 0;
      const num = b.ratingNum || 0;
      const minActive = Math.min(...populated.filter((p) => p.ratingNum !== null).map((p) => p.ratingNum!));
      const maxActive = Math.max(...populated.filter((p) => p.ratingNum !== null).map((p) => p.ratingNum!));
      return num >= Math.max(800, minActive - 100) && num <= Math.min(3500, maxActive + 100);
    });
  }, [ratingHistogram]);

  // 3. Tag Strength (top 15)
  const tagStrengths = useMemo(() => computeTagStrength(allProblems).slice(0, 15), [allProblems]);

  // 4. Verdict Breakdown
  const verdictBreakdown = useMemo(
    () => computeVerdictBreakdown(allProblems, verdictCounts),
    [allProblems, verdictCounts]
  );

  // 5. Activity Heatmap (52 weeks = 364 days)
  const heatmapData = useMemo(
    () => computeActivityHeatmap(activity, allProblems, 364),
    [activity, allProblems]
  );

  // 6. Problem Position Performance
  const positionPerf = useMemo(() => computePositionPerformance(contests), [contests]);

  return (
    <div className="space-y-6">
      {/* 1. Rating Progression Graph */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">Rating Progression</h2>
            <p className="text-xs text-[var(--muted)]">Codeforces contest rating timeline and delta performance</p>
          </div>
          {phase2Status !== "pending" && phase2Status !== "failed" && ratingSeries.length > 0 && (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-[var(--muted)]">
                Min: <strong className="text-[var(--text)]">{Math.min(...ratingSeries.map((r) => r.newRating))}</strong>
              </span>
              <span className="text-[var(--muted)]">
                Max: <strong className="text-[var(--text)]">{Math.max(...ratingSeries.map((r) => r.newRating))}</strong>
              </span>
              <span className="text-[var(--muted)]">
                Current: <strong className="text-[var(--accent)]">{ratingSeries[ratingSeries.length - 1].newRating}</strong>
              </span>
            </div>
          )}
        </div>

        {phase2Status === "pending" ? (
          <div className="h-48 flex flex-col items-center justify-center bg-[var(--background)] rounded border border-dashed border-[var(--border)] animate-pulse">
            <span className="text-xs text-[var(--muted)]">Loading rating history from Codeforces...</span>
          </div>
        ) : phase2Status === "failed" ? (
          <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded flex items-center justify-between text-xs text-amber-800 dark:text-amber-200">
            <span>Contest rating history is currently unavailable (Option A active).</span>
            {onRetryPhase2 && (
              <button
                onClick={onRetryPhase2}
                className="px-2.5 py-1 bg-[var(--surface)] border border-[var(--border)] rounded font-medium hover:border-[var(--accent)] transition-colors"
              >
                Retry
              </button>
            )}
          </div>
        ) : ratingSeries.length === 0 ? (
          <div className="h-32 flex items-center justify-center text-xs text-[var(--muted)] bg-[var(--background)] rounded">
            No rated contests recorded for this user.
          </div>
        ) : (
          <RatingChart series={ratingSeries} />
        )}
      </section>

      {/* Grid: 2. Solved by Rating & 3. Tag Strength */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2. Solved-by-Rating Histogram */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Solved by Rating</h2>
              <p className="text-xs text-[var(--muted)]">Problem difficulty distribution (in-contest vs upsolved)</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 text-[var(--muted)]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-green)]" /> Contest
              </span>
              <span className="flex items-center gap-1.5 text-[var(--muted)]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-gold)]" /> Upsolved
              </span>
              <span className="flex items-center gap-1.5 text-[var(--muted)]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-red)]" /> Attempted
              </span>
            </div>
          </div>
          <RatingHistogramChart buckets={activeRatingBuckets} />
        </section>

        {/* 3. Tag Strength */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Top Problem Tags</h2>
              <p className="text-xs text-[var(--muted)]">Solve rate and count across most practiced topics</p>
            </div>
            <span className="text-xs text-[var(--muted)]">Top {tagStrengths.length}</span>
          </div>
          <TagStrengthChart tags={tagStrengths} />
        </section>
      </div>

      {/* Grid: 4. Verdict Breakdown & 6. Problem Position */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 4. Verdict Breakdown */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Verdict Breakdown</h2>
              <p className="text-xs text-[var(--muted)]">Submission results across all recorded attempts</p>
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--text)]">
              {verdictBreakdown.totalSubmissions.toLocaleString()} Submissions
            </span>
          </div>
          <VerdictBreakdownChart breakdown={verdictBreakdown} />
        </section>

        {/* 6. Problem Position Performance */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Performance by Position</h2>
              <p className="text-xs text-[var(--muted)]">Solve speed and success rate by contest problem slot (A-F+)</p>
            </div>
          </div>
          <PositionPerformanceView positions={positionPerf} />
        </section>
      </div>

      {/* 5. Activity Heatmap */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">Submissions Heatmap</h2>
            <p className="text-xs text-[var(--muted)]">Past 52 weeks of contest & practice activity</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-[var(--muted)]">
              Total Submissions: <strong className="text-[var(--text)]">{heatmapData.totalSubmissions}</strong>
            </span>
            <span className="text-[var(--muted)]">
              Current Streak: <strong className="text-[var(--accent)]">{heatmapData.currentStreak} days</strong>
            </span>
            <span className="text-[var(--muted)]">
              Longest Streak: <strong className="text-[var(--text)]">{heatmapData.maxStreak} days</strong>
            </span>
          </div>
        </div>
        <ActivityHeatmapChart data={heatmapData} />
      </section>
    </div>
  );
}

// ============================================================================
// Subcomponent: 1. Rating Chart (SVG)
// ============================================================================
function RatingChart({ series }: { series: ReturnType<typeof computeRatingSeries> }) {
  if (series.length === 0) return null;

  const width = 800;
  const height = 200;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 15;
  const padBottom = 25;

  const minRating = Math.floor(Math.min(...series.map((s) => s.newRating)) / 100) * 100 - 100;
  const maxRating = Math.ceil(Math.max(...series.map((s) => s.newRating)) / 100) * 100 + 100;
  const ratingRange = Math.max(200, maxRating - minRating);

  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const points = series.map((s, idx) => {
    const x = padLeft + (idx / Math.max(1, series.length - 1)) * plotWidth;
    const y = padTop + plotHeight - ((s.newRating - minRating) / ratingRange) * plotHeight;
    return { ...s, x, y };
  });

  const pathD = points.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaD = `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`;

  // Grid steps (3-4 horizontal lines)
  const gridSteps: number[] = [];
  const stepSize = ratingRange > 800 ? 200 : 100;
  for (let r = Math.ceil(minRating / stepSize) * stepSize; r <= maxRating; r += stepSize) {
    gridSteps.push(r);
  }

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[500px]">
        {/* Horizontal grid lines */}
        {gridSteps.map((r) => {
          const y = padTop + plotHeight - ((r - minRating) / ratingRange) * plotHeight;
          return (
            <g key={r}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="text-[10px] fill-[var(--muted)] font-mono"
              >
                {r}
              </text>
            </g>
          );
        })}

        {/* Gradient Area Fill */}
        <defs>
          <linearGradient id="ratingGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill="url(#ratingGradient)" />

        {/* Rating Line */}
        <path
          d={pathD}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data Points */}
        {points.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r="3.5"
            className="fill-[var(--surface)] stroke-[var(--accent)] stroke-2 hover:r-5 cursor-pointer transition-all"
          >
            <title>{`${p.contestName}\nRating: ${p.newRating} (${p.delta >= 0 ? "+" : ""}${p.delta})\nDate: ${p.date.slice(0, 10)}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

// ============================================================================
// Subcomponent: 2. Solved-by-Rating Histogram (SVG)
// ============================================================================
function RatingHistogramChart({ buckets }: { buckets: RatingBucket[] }) {
  if (buckets.length === 0) {
    return <div className="text-xs text-[var(--muted)] py-8 text-center">No problems solved yet.</div>;
  }

  const width = 600;
  const height = 180;
  const padLeft = 35;
  const padRight = 15;
  const padTop = 15;
  const padBottom = 30;

  const maxTotal = Math.max(1, ...buckets.map((b) => b.totalSolved + b.attempted));
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const barWidth = Math.max(6, Math.min(24, (plotWidth / buckets.length) * 0.75));
  const slotWidth = plotWidth / buckets.length;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[400px]">
        {/* Y Axis line */}
        <line
          x1={padLeft}
          y1={padTop + plotHeight}
          x2={width - padRight}
          y2={padTop + plotHeight}
          stroke="var(--border)"
          strokeWidth="1"
        />

        {buckets.map((b, idx) => {
          const x = padLeft + idx * slotWidth + (slotWidth - barWidth) / 2;

          const contestH = (b.solvedInContest / maxTotal) * plotHeight;
          const upsolvedH = (b.upsolved / maxTotal) * plotHeight;
          const attemptedH = (b.attempted / maxTotal) * plotHeight;

          const contestY = padTop + plotHeight - contestH;
          const upsolvedY = contestY - upsolvedH;
          const attemptedY = upsolvedY - attemptedH;

          return (
            <g key={b.rating}>
              {/* Contest Solved (Green) */}
              {b.solvedInContest > 0 && (
                <rect
                  x={x}
                  y={contestY}
                  width={barWidth}
                  height={contestH}
                  fill="var(--status-green)"
                  rx="1"
                />
              )}
              {/* Upsolved (Gold) */}
              {b.upsolved > 0 && (
                <rect
                  x={x}
                  y={upsolvedY}
                  width={barWidth}
                  height={upsolvedH}
                  fill="var(--status-gold)"
                  rx="1"
                />
              )}
              {/* Attempted Only (Red) */}
              {b.attempted > 0 && (
                <rect
                  x={x}
                  y={attemptedY}
                  width={barWidth}
                  height={attemptedH}
                  fill="var(--status-red)"
                  rx="1"
                />
              )}

              {/* Hover Tooltip */}
              <rect
                x={x}
                y={padTop}
                width={barWidth}
                height={plotHeight}
                fill="transparent"
                className="cursor-pointer hover:opacity-10 hover:fill-[var(--accent)]"
              >
                <title>{`Rating ${b.rating}\nSolved in Contest: ${b.solvedInContest}\nUpsolved: ${b.upsolved}\nAttempted: ${b.attempted}`}</title>
              </rect>

              {/* X Axis Label */}
              <text
                x={x + barWidth / 2}
                y={padTop + plotHeight + 14}
                textAnchor="middle"
                className="text-[9px] fill-[var(--muted)] font-mono"
              >
                {b.rating === "Unrated" ? "?" : b.rating}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ============================================================================
// Subcomponent: 3. Tag Strength Bars (HTML / SVG)
// ============================================================================
function TagStrengthChart({ tags }: { tags: TagStrength[] }) {
  if (tags.length === 0) {
    return <div className="text-xs text-[var(--muted)] py-8 text-center">No tagged problems available.</div>;
  }

  const maxTotal = Math.max(1, ...tags.map((t) => t.totalEncountered));

  return (
    <div className="space-y-2.5">
      {tags.map((t) => {
        const pct = Math.round(t.solveRate * 100);
        const barWidthPct = Math.min(100, Math.round((t.totalEncountered / maxTotal) * 100));

        return (
          <div key={t.tag} className="text-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="font-medium text-[var(--text)]">{t.tag}</span>
              <span className="text-[var(--muted)] font-mono text-[11px]">
                {t.totalSolved}/{t.totalEncountered} ({pct}%)
              </span>
            </div>
            <div className="w-full bg-[var(--background)] h-2 rounded-full overflow-hidden flex border border-[var(--border)]">
              <div
                style={{ width: `${barWidthPct * t.solveRate}%` }}
                className="bg-[var(--accent)] h-full"
                title={`Solved: ${t.totalSolved}`}
              />
              <div
                style={{ width: `${barWidthPct * (1 - t.solveRate)}%` }}
                className="bg-[var(--status-red)] opacity-60 h-full"
                title={`Attempted: ${t.attempted}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// Subcomponent: 4. Verdict Breakdown
// ============================================================================
function VerdictBreakdownChart({ breakdown }: { breakdown: ReturnType<typeof computeVerdictBreakdown> }) {
  const { items, totalSubmissions } = breakdown;

  if (totalSubmissions === 0 || items.length === 0) {
    return <div className="text-xs text-[var(--muted)] py-8 text-center">No submissions recorded.</div>;
  }

  // Verdict colors mapping
  const getColor = (abbrev: string) => {
    switch (abbrev) {
      case "AC":
        return "var(--status-green)";
      case "WA":
        return "var(--status-red)";
      case "TLE":
        return "var(--status-gold)";
      case "MLE":
        return "#9333ea";
      case "CE":
        return "var(--muted)";
      default:
        return "var(--border)";
    }
  };

  return (
    <div className="space-y-4">
      {/* Stacked bar representation */}
      <div className="h-4 rounded-full overflow-hidden flex border border-[var(--border)] bg-[var(--background)]">
        {items.map((it) => (
          <div
            key={it.verdict}
            style={{
              width: `${Math.max(1, it.percentage)}%`,
              backgroundColor: getColor(it.abbreviation),
            }}
            title={`${it.abbreviation} (${it.verdict}): ${it.count} (${it.percentage}%)`}
          />
        ))}
      </div>

      {/* Breakdown list */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        {items.map((it) => (
          <div
            key={it.verdict}
            className="flex items-center justify-between p-2 rounded bg-[var(--background)] border border-[var(--border)]"
          >
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: getColor(it.abbreviation) }}
              />
              <span className="font-semibold text-[var(--text)]">{it.abbreviation}</span>
              <span className="text-[var(--muted)] truncate max-w-[90px]">{it.verdict}</span>
            </div>
            <span className="font-mono text-[var(--text)] text-[11px]">
              {it.count} ({it.percentage}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Subcomponent: 5. Activity Heatmap
// ============================================================================
function ActivityHeatmapChart({ data }: { data: ReturnType<typeof computeActivityHeatmap> }) {
  const { days } = data;
  if (days.length === 0) return null;

  // Group 364 days into 52 weeks (columns) of 7 days (rows)
  const weeks: Array<typeof days> = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  const getCellFill = (level: number) => {
    switch (level) {
      case 0:
        return "var(--surface)";
      case 1:
        return "rgba(180, 83, 9, 0.25)";
      case 2:
        return "rgba(180, 83, 9, 0.50)";
      case 3:
        return "rgba(180, 83, 9, 0.75)";
      case 4:
        return "var(--accent)";
      default:
        return "var(--surface)";
    }
  };

  const cellSize = 11;
  const cellGap = 3;
  const width = weeks.length * (cellSize + cellGap) + 10;
  const height = 7 * (cellSize + cellGap) + 10;

  return (
    <div className="space-y-3">
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[700px]">
          {weeks.map((week, wIdx) => {
            const x = wIdx * (cellSize + cellGap);
            return (
              <g key={wIdx}>
                {week.map((day, dIdx) => {
                  const y = dIdx * (cellSize + cellGap);
                  return (
                    <rect
                      key={day.date}
                      x={x}
                      y={y}
                      width={cellSize}
                      height={cellSize}
                      rx="2"
                      fill={getCellFill(day.level)}
                      stroke="var(--border)"
                      strokeWidth="1"
                      className="cursor-pointer hover:stroke-[var(--accent)]"
                    >
                      <title>{`${day.count} submissions on ${day.date}`}</title>
                    </rect>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-end gap-1.5 text-xs text-[var(--muted)]">
        <span>Less</span>
        <span className="w-2.5 h-2.5 rounded-sm border border-[var(--border)]" style={{ backgroundColor: getCellFill(0) }} />
        <span className="w-2.5 h-2.5 rounded-sm border border-[var(--border)]" style={{ backgroundColor: getCellFill(1) }} />
        <span className="w-2.5 h-2.5 rounded-sm border border-[var(--border)]" style={{ backgroundColor: getCellFill(2) }} />
        <span className="w-2.5 h-2.5 rounded-sm border border-[var(--border)]" style={{ backgroundColor: getCellFill(3) }} />
        <span className="w-2.5 h-2.5 rounded-sm border border-[var(--border)]" style={{ backgroundColor: getCellFill(4) }} />
        <span>More</span>
      </div>
    </div>
  );
}

// ============================================================================
// Subcomponent: 6. Position Performance
// ============================================================================
function PositionPerformanceView({ positions }: { positions: ReturnType<typeof computePositionPerformance> }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {positions.map((p) => {
        const pct = Math.round(p.solveRate * 100);
        return (
          <div
            key={p.positionKey}
            className="p-3 rounded-lg bg-[var(--background)] border border-[var(--border)] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-[var(--accent)]">{p.positionKey}</span>
              <span className="text-xs font-semibold text-[var(--text)]">{pct}%</span>
            </div>

            <div className="space-y-1 text-[11px] text-[var(--muted)]">
              <div className="flex justify-between">
                <span>Solved:</span>
                <span className="font-medium text-[var(--text)]">
                  {p.totalSolved}/{p.totalEncountered}
                </span>
              </div>
              <div className="flex justify-between">
                <span>In-Contest:</span>
                <span className="text-[var(--status-green)] font-medium">{p.solvedInContest}</span>
              </div>
              <div className="flex justify-between">
                <span>Upsolved:</span>
                <span className="text-[var(--status-gold)] font-medium">{p.upsolved}</span>
              </div>
              <div className="flex justify-between">
                <span>Median Time:</span>
                <span className="font-mono text-[var(--text)]">{formatSolveTime(p.medianTimeToSolveSec)}</span>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-[var(--surface)] h-1.5 rounded-full overflow-hidden mt-3 border border-[var(--border)]">
              <div
                style={{ width: `${pct}%` }}
                className="bg-[var(--accent)] h-full"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
