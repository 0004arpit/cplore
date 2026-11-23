import { SubmissionVerdict } from "../types";

const FAILURE_VERDICTS = new Set<string>([
  "WRONG_ANSWER",
  "COMPILATION_ERROR",
  "RUNTIME_ERROR",
  "TIME_LIMIT_EXCEEDED",
  "MEMORY_LIMIT_EXCEEDED",
  "IDLENESS_LIMIT_EXCEEDED",
  "PRESENTATION_ERROR",
  "SECURITY_VIOLATED",
  "CHALLENGED",
  "PARTIAL",
]);

const NON_FAILURE_VERDICTS = new Set<string>([
  "OK",
  "SKIPPED",
  "TESTING",
  "REJECTED",
  "FAILED",
  "CRASHED",
  "INPUT_PREPARATION_CRASHED",
]);

/**
 * Pure function to check if a verdict counts as a failure.
 * YES list: WRONG_ANSWER, COMPILATION_ERROR, RUNTIME_ERROR, TIME_LIMIT_EXCEEDED,
 *           MEMORY_LIMIT_EXCEEDED, IDLENESS_LIMIT_EXCEEDED, PRESENTATION_ERROR,
 *           SECURITY_VIOLATED, CHALLENGED, PARTIAL.
 * NO list:  SKIPPED, TESTING, REJECTED, FAILED, CRASHED, INPUT_PREPARATION_CRASHED, missing verdict.
 */
export function countsAsFailure(verdict: SubmissionVerdict | string | null | undefined): boolean {
  if (!verdict) return false;
  return FAILURE_VERDICTS.has(verdict);
}

