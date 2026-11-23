import { ProblemWithContestContext } from "./sort";

export interface ExportMetadata {
  handle: string;
  exportedAt: string;
  totalCount: number;
  filters?: Record<string, unknown>;
}

export interface ExportProblemRecord {
  id: string;
  canonical: string;
  index: string;
  name: string;
  rating: number | null;
  status: string;
  failed: number;
  attempts: number;
  solvedBy: number;
  tags: string[];
  url: string;
  contestStart: string | null;
  contestDivision: string | null;
  contestRatingChange: number | null;
}

export interface JsonExportPayload {
  meta: ExportMetadata;
  problems: ExportProblemRecord[];
}

/**
 * Formula injection protection per OWASP guidelines:
 * If a field starts with =, +, -, @, \t, or \r, prepend with a single quote (').
 */
export function sanitizeForCsvFormulaInjection(val: string): string {
  if (!val || typeof val !== "string") return val;
  const firstChar = val.charAt(0);
  if (firstChar === "=" || firstChar === "+" || firstChar === "-" || firstChar === "@" || firstChar === "\t" || firstChar === "\r") {
    return `'${val}`;
  }
  return val;
}

/**
 * RFC 4180 CSV field formatting:
 * - Sanitizes against spreadsheet formula injection
 * - Wraps in double quotes if it contains comma, newline, carriage return, or double quote
 * - Escapes double quotes by doubling them (" -> "")
 */
export function escapeCsvField(val: unknown): string {
  if (val === null || val === undefined) return "";

  let str = String(val);

  // Apply formula injection protection to string values
  str = sanitizeForCsvFormulaInjection(str);

  const needsQuotes =
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r");

  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export const CSV_HEADERS = [
  "Problem ID",
  "Canonical ID",
  "Index",
  "Name",
  "Rating",
  "Status",
  "Failed Submissions",
  "Attempts",
  "Solved By (Global)",
  "Tags",
  "Contest Date",
  "Division",
  "Contest Rating Change",
  "URL",
] as const;

export function serializeProblemsToCsv(problems: ProblemWithContestContext[]): string {
  const headerLine = CSV_HEADERS.map((h) => escapeCsvField(h)).join(",");

  const lines = problems.map((p) => {
    const fields = [
      p.id,
      p.canonical,
      p.index,
      p.name,
      p.rating !== null ? p.rating : "",
      p.status,
      p.failed,
      p.attempts,
      p.solvedBy,
      (p.tags || []).join("; "),
      p.contestStart || "",
      p.contestDivision || "",
      p.contestRatingChange !== null ? p.contestRatingChange : "",
      p.url,
    ];
    return fields.map((f) => escapeCsvField(f)).join(",");
  });

  return [headerLine, ...lines].join("\r\n");
}

export function serializeProblemsToJson(
  problems: ProblemWithContestContext[],
  meta: ExportMetadata
): string {
  const payload: JsonExportPayload = {
    meta,
    problems: problems.map((p) => ({
      id: p.id,
      canonical: p.canonical,
      index: p.index,
      name: p.name,
      rating: p.rating,
      status: p.status,
      failed: p.failed,
      attempts: p.attempts,
      solvedBy: p.solvedBy,
      tags: p.tags || [],
      url: p.url,
      contestStart: p.contestStart,
      contestDivision: p.contestDivision,
      contestRatingChange: p.contestRatingChange,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Triggers a client-side file download via Blob and URL.createObjectURL.
 */
export function downloadFile(content: string, filename: string, mimeType: string): void {
  if (typeof window === "undefined") return;

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
