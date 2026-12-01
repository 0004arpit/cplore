import { CodeforcesUnavailableError } from "@/lib/providers/codeforces/client";

/**
 * Typed errors for sheet actions (/daily, /swap, /verify and the sheet page) and one pure
 * mapper from any thrown value to an HTTP status + safe body. Keeping the mapping here means
 * the three routes cannot drift apart again.
 */

/**
 * Thrown when the per-user Codeforces refresh budget is exhausted.
 * Mapped to HTTP 429.
 */
export class SheetsRefreshRateLimitedError extends Error {
  constructor(message = "Too many solve refreshes. Please try again shortly.") {
    super(message);
    this.name = "SheetsRefreshRateLimitedError";
  }
}

export const LINKED_HANDLE_NOT_FOUND_MESSAGE =
  "Linked Codeforces handle was not found — please re-link in Settings.";

/**
 * Codeforces reports the linked handle as unknown (renamed or deleted account).
 * Mapped to HTTP 422: the request is well-formed, but the account's link is stale.
 */
export class LinkedHandleNotFoundError extends Error {
  constructor(message = LINKED_HANDLE_NOT_FOUND_MESSAGE) {
    super(message);
    this.name = "LinkedHandleNotFoundError";
  }
}

/** A user-facing sheet error with a fixed HTTP status and a message that is safe to show. */
export class SheetActionError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "SheetActionError";
    this.status = status;
  }
}

export type SheetAction = "daily" | "swap" | "verify";

export interface MappedSheetError {
  status: number;
  body: { error: string; message?: string };
  headers?: Record<string, string>;
}

export const CODEFORCES_UNAVAILABLE_MESSAGE =
  "Codeforces is currently unavailable. Please try again shortly.";

/** Exact messages raised by public.swap_item (0005 / 0011) with SQLSTATE P0001. */
const SWAP_GUARD_MESSAGES = new Set(["item not swappable", "swap only allowed on today's set"]);

function postgresErrorParts(err: unknown): { code: string; message: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const code = (err as { code?: unknown }).code;
  const message = (err as { message?: unknown }).message;
  if (typeof code !== "string") return null;
  return { code, message: typeof message === "string" ? message : "" };
}

/**
 * Maps an error thrown by a sheet action to a response. Returns null for unexpected errors,
 * which the caller logs and answers with the generic 500.
 */
export function mapSheetActionError(err: unknown, action: SheetAction): MappedSheetError | null {
  if (err instanceof SheetsRefreshRateLimitedError) {
    return {
      status: 429,
      body: { error: "rate_limit_exceeded", message: "Too many requests. Please try again later." },
      headers: { "Retry-After": "60" },
    };
  }

  if (err instanceof CodeforcesUnavailableError) {
    // No set is created or changed when Codeforces cannot be reached.
    return { status: 503, body: { error: CODEFORCES_UNAVAILABLE_MESSAGE } };
  }

  if (err instanceof LinkedHandleNotFoundError) {
    return { status: 422, body: { error: LINKED_HANDLE_NOT_FOUND_MESSAGE } };
  }

  if (err instanceof SheetActionError) {
    return { status: err.status, body: { error: err.message } };
  }

  if (action === "swap") {
    const pg = postgresErrorParts(err);
    if (pg) {
      // CHECK (swaps_used between 0 and 2) on daily_sets
      if (pg.code === "23514") {
        return { status: 400, body: { error: "Maximum limit of 2 swaps per day reached." } };
      }
      // swap_item guards: item solved/foreign, or the set is not today's in its own timezone
      if (pg.code === "P0001" && SWAP_GUARD_MESSAGES.has(pg.message)) {
        return {
          status: 400,
          body: { error: "Only unsolved items in today's set can be swapped." },
        };
      }
      // Two concurrent swaps picked the same replacement: unique (sheet_id, canonical_id)
      if (pg.code === "23505") {
        return {
          status: 409,
          body: { error: "Another swap on this set happened at the same time. Please retry." },
        };
      }
    }
  }

  return null;
}

export interface SheetPageErrorView {
  title: string;
  message: string;
  /** Show a link to Settings (re-link a handle). */
  settingsLink: boolean;
}

/**
 * What the sheet page shows when today's set could not be generated. Returns
 * "not_found" for a missing/foreign sheet; never falls back to an older set.
 */
export function describeSheetPageError(err: unknown): SheetPageErrorView | "not_found" {
  const mapped = mapSheetActionError(err, "daily");
  if (mapped?.status === 404) return "not_found";
  if (mapped?.status === 503) {
    const message =
      err instanceof Error && err.name === "CodeforcesDisabledError"
        ? err.message
        : "Codeforces is not responding, so today's set could not be created. Try again in a few minutes.";
    return { title: "Codeforces Unavailable", message, settingsLink: false };
  }
  if (mapped?.status === 429) {
    return {
      title: "Rate Limited",
      message: "Too many solve refreshes right now. Please try again in a minute.",
      settingsLink: false,
    };
  }
  if (mapped?.status === 422) {
    return { title: "Linked Handle Not Found", message: mapped.body.error, settingsLink: true };
  }
  return {
    title: "Something went wrong",
    message: "Today's set could not be created. Please try again later.",
    settingsLink: false,
  };
}
