/**
 * Pure formatters to ensure zero hydration mismatches between server and client.
 */

export function formatDateUtc(isoString: string | null | undefined): string {
  if (!isoString) return "Date Unknown";
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "Date Unknown";
    return d.toISOString().split("T")[0]; // e.g. 2026-11-23
  } catch {
    return "Date Unknown";
  }
}

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return "0";
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

