import React from "react";
import { ProblemWithContestContext } from "@/lib/analyzer/sort";
import { ProblemStatus } from "@/lib/providers/codeforces/classify";
import { formatDateUtc, formatNumber } from "@/lib/format";

export interface ProblemNoteData {
  status: "todo" | "done" | "skipped" | null;
  note: string | null;
}

interface ProblemsViewProps {
  problems: ProblemWithContestContext[];
  notesMap?: Record<string, ProblemNoteData>;
  isLoggedIn?: boolean;
  onSaveNote?: (
    problemId: string,
    status: "todo" | "done" | "skipped" | null,
    note: string | null
  ) => Promise<void>;
}

function formatTime(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "-";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs.toString().padStart(2, "0")}s`;
}

function formatFails(fails: Record<string, number>): string {
  const parts = Object.entries(fails)
    .filter(([, count]) => count > 0)
    .map(([verdict, count]) => {
      let short = verdict;
      if (verdict === "WRONG_ANSWER") short = "WA";
      else if (verdict === "COMPILATION_ERROR") short = "CE";
      else if (verdict === "TIME_LIMIT_EXCEEDED") short = "TLE";
      else if (verdict === "MEMORY_LIMIT_EXCEEDED") short = "MLE";
      else if (verdict === "RUNTIME_ERROR") short = "RTE";
      return `${count} ${short}`;
    });

  return parts.length > 0 ? parts.join(", ") : "-";
}

function getStatusBadge(status: ProblemStatus, mode?: "C" | "O" | "V" | "P" | null) {
  switch (status) {
    case "solved_in_contest": {
      const badge = mode === "C" ? "L" : mode === "V" ? "V" : mode === "O" ? "O" : null;
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-green)] text-white">
          <span>✓</span> Solved
          {badge && (
            <span
              className="px-1 rounded bg-black/25 text-[10px] font-bold tracking-wider"
              title={badge === "L" ? "Live" : badge === "V" ? "Virtual" : "Out of Competition"}
            >
              {badge}
            </span>
          )}
        </span>
      );
    }
    case "upsolved":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-gold)] text-white">
          <span>★</span> Upsolved
        </span>
      );
    case "attempted":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-red)] text-white">
          <span>✕</span> Attempted
        </span>
      );
    case "never":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-[var(--status-sky)] text-white">
          <span>○</span> Never Attempted
        </span>
      );
  }
}

export function ProblemsView({
  problems,
  notesMap = {},
  isLoggedIn = false,
  onSaveNote,
}: ProblemsViewProps) {
  const [editingProblem, setEditingProblem] = React.useState<ProblemWithContestContext | null>(null);
  const [editStatus, setEditStatus] = React.useState<"todo" | "done" | "skipped" | "">("");
  const [editNote, setEditNote] = React.useState<string>("");
  const [isSaving, setIsSaving] = React.useState(false);

  const openNoteEditor = (p: ProblemWithContestContext) => {
    setEditingProblem(p);
    const existing = notesMap[p.id];
    setEditStatus(existing?.status || "");
    setEditNote(existing?.note || "");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProblem || !onSaveNote) return;
    setIsSaving(true);
    try {
      await onSaveNote(
        editingProblem.id,
        editStatus ? (editStatus as "todo" | "done" | "skipped") : null,
        editNote.trim() ? editNote.trim() : null
      );
      setEditingProblem(null);
    } catch (err) {
      console.error("Save note error:", err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="border border-[var(--border)] rounded-lg bg-[var(--surface)] overflow-x-auto shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-[var(--background)] text-xs text-[var(--muted)] border-b border-[var(--border)]">
          <tr>
            <th className="py-3 px-4 font-semibold">Problem</th>
            <th className="py-3 px-4 font-semibold">Status</th>
            <th className="py-3 px-4 font-semibold">Rating</th>
            <th className="py-3 px-4 font-semibold">Division</th>
            <th className="py-3 px-4 font-semibold">Date</th>
            <th className="py-3 px-4 font-semibold">Failed Attempts</th>
            <th className="py-3 px-4 font-semibold">Time to Solve</th>
            <th className="py-3 px-4 font-semibold">Global Solved</th>
            <th className="py-3 px-4 font-semibold">Notes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {problems.map((p) => {
            const dateStr = formatDateUtc(p.contestStart);
            const noteData = notesMap[p.id];

            return (
              <tr key={p.id} className="hover:bg-[var(--background)] transition-colors">
                <td className="py-3 px-4">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono font-semibold text-[var(--accent)]">
                      {p.index}
                    </span>
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[var(--text)] hover:text-[var(--accent)] hover:underline"
                    >
                      {p.name}
                    </a>
                  </div>
                  {p.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {p.tags.map((t) => (
                        <span
                          key={t}
                          className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--background)] text-[var(--muted)]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </td>

                <td className="py-3 px-4">{getStatusBadge(p.status, p.mode)}</td>

                <td className="py-3 px-4 font-mono text-xs">
                  {p.rating !== null ? (
                    p.rating
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--border)] text-[var(--muted)]">
                      Unrated
                    </span>
                  )}
                </td>

                <td className="py-3 px-4">
                  <span className="uppercase text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)]">
                    {p.contestDivision || "other"}
                  </span>
                </td>

                <td className="py-3 px-4 text-xs text-[var(--muted)]">{dateStr}</td>

                <td className="py-3 px-4 text-xs font-mono">
                  {p.failed > 0 ? (
                    <span className="text-[var(--status-red)] font-semibold">
                      {formatFails(p.fails)}
                    </span>
                  ) : (
                    <span className="text-[var(--muted)]">-</span>
                  )}
                </td>

                <td className="py-3 px-4 text-xs font-mono text-[var(--muted)]">
                  {p.status === "solved_in_contest" ? formatTime(p.solvedAtSec) : "-"}
                </td>

                <td className="py-3 px-4 text-xs text-[var(--muted)]">
                  {formatNumber(p.solvedBy)}
                </td>

                <td className="py-3 px-4">
                  {isLoggedIn ? (
                    <button
                      type="button"
                      onClick={() => openNoteEditor(p)}
                      className="flex items-center gap-1.5 text-xs px-2 py-1 rounded bg-[var(--background)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] transition-colors cursor-pointer"
                      title={noteData?.note || "Add note"}
                    >
                      {noteData?.status ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded uppercase ${
                            noteData.status === "todo"
                              ? "bg-amber-500/20 text-amber-500"
                              : noteData.status === "done"
                              ? "bg-green-500/20 text-green-500"
                              : "bg-gray-500/20 text-gray-400"
                          }`}
                        >
                          {noteData.status}
                        </span>
                      ) : (
                        <span>📝</span>
                      )}
                      {noteData?.note && (
                        <span className="max-w-[80px] truncate text-[11px] text-[var(--muted)]">
                          {noteData.note}
                        </span>
                      )}
                    </button>
                  ) : (
                    <span
                      title="Sign in to add notes & problem status"
                      className="text-xs text-[var(--muted)] opacity-50 cursor-not-allowed"
                    >
                      —
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Note Editor Modal */}
      {editingProblem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 max-w-md w-full shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <h3 className="font-bold text-sm text-[var(--text)]">
                  Problem Notes: {editingProblem.index}. {editingProblem.name}
                </h3>
                <span className="text-xs text-[var(--muted)]">
                  Saved privately to your account
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingProblem(null)}
                className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1">
                  Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                >
                  <option value="">None</option>
                  <option value="todo">Todo</option>
                  <option value="done">Done</option>
                  <option value="skipped">Skipped</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                    Note
                  </label>
                  <span className="text-[10px] text-[var(--muted)]">
                    {editNote.length} / 4000
                  </span>
                </div>
                <textarea
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  maxLength={4000}
                  rows={4}
                  placeholder="Notes, insights, or approaches for this problem..."
                  className="w-full p-2.5 text-xs rounded border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setEditingProblem(null)}
                  className="px-3 py-1.5 text-xs rounded border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-semibold rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save Note"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

