"use client";

import React from "react";
import { SheetDailySetState } from "@/lib/sheets/streak";

interface StreakHeatmapProps {
  sets: SheetDailySetState[];
  todayStr: string;
}

export function StreakHeatmap({ sets, todayStr }: StreakHeatmapProps) {
  // Generate the last 42 days (6 weeks) ending on today's week
  const days: Array<{
    dateStr: string;
    status: "complete" | "partial" | "empty";
    itemCount: number;
    solvedCount: number;
  }> = [];

  const setsMap = new Map<string, SheetDailySetState>();
  for (const s of sets) {
    setsMap.set(s.set_date, s);
  }

  const [y, m, d] = todayStr.split("-").map(Number);
  const todayUtc = new Date(Date.UTC(y, m - 1, d));

  // Determine days to display (last 35 days, 5 weeks)
  for (let i = 34; i >= 0; i--) {
    const curDate = new Date(todayUtc.getTime() - i * 86400000);
    const dateStr = curDate.toISOString().slice(0, 10);
    const s = setsMap.get(dateStr);

    if (!s || !s.items || s.items.length === 0) {
      days.push({ dateStr, status: "empty", itemCount: 0, solvedCount: 0 });
    } else {
      const solved = s.items.filter((item) => item.solved_at !== null).length;
      if (solved === s.items.length) {
        days.push({ dateStr, status: "complete", itemCount: s.items.length, solvedCount: solved });
      } else if (solved > 0) {
        days.push({ dateStr, status: "partial", itemCount: s.items.length, solvedCount: solved });
      } else {
        days.push({ dateStr, status: "empty", itemCount: s.items.length, solvedCount: 0 });
      }
    }
  }

  // Group into columns of 7 days
  const weeks: typeof days[] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  return (
    <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-xl">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-[var(--text)]">Daily Practice Heatmap</h3>
        <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[var(--border)] inline-block" />
            <span>None</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/70 inline-block" />
            <span>Partial</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
            <span>Complete</span>
          </div>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1" role="region" aria-label="Activity calendar">
        {weeks.map((week, wIdx) => (
          <div key={wIdx} className="flex flex-col gap-1.5">
            {week.map((day) => {
              const isToday = day.dateStr === todayStr;
              let bg = "bg-[var(--border)]";
              if (day.status === "complete") bg = "bg-emerald-500";
              else if (day.status === "partial") bg = "bg-amber-500/70";

              return (
                <div
                  key={day.dateStr}
                  title={`${day.dateStr}: ${day.solvedCount}/${day.itemCount} solved${isToday ? " (Today)" : ""}`}
                  aria-label={`${day.dateStr}: ${day.status}`}
                  className={`w-3.5 h-3.5 rounded-xs transition-transform hover:scale-125 cursor-pointer ${bg} ${
                    isToday ? "ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--background)]" : ""
                  }`}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

