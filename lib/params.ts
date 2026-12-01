/**
 * Strict parsing of numeric route parameters. parseInt("12abc") is 12 and
 * parseInt("1e3") is 1; this accepts only a plain positive decimal integer that is a safe
 * JS integer (bigint identity columns stay far below 2^53 at CpLore's scale).
 */
const POSITIVE_INT = /^[1-9][0-9]{0,15}$/;

export function parsePositiveIntParam(raw: unknown): number | null {
  if (typeof raw !== "string" || !POSITIVE_INT.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}
