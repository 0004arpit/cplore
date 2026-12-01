import { acquireGlobalThrottle } from "@/lib/ratelimit";
import { isCodeforcesEnabled } from "@/lib/flags";

export class CodeforcesUnavailableError extends Error {
  readonly code = "codeforces_unavailable";
  readonly statusCode = 503;

  constructor(message = "Codeforces is not responding.") {
    super(message);
    this.name = "CodeforcesUnavailableError";
  }
}

export const CODEFORCES_DISABLED_MESSAGE = "Codeforces support is temporarily turned off.";

/**
 * PLATFORM_CODEFORCES=off. A CodeforcesUnavailableError subclass, so every
 * existing 503 mapping applies; it is thrown before any network call and never retried.
 */
export class CodeforcesDisabledError extends CodeforcesUnavailableError {
  constructor(message = CODEFORCES_DISABLED_MESSAGE) {
    super(message);
    this.name = "CodeforcesDisabledError";
  }
}

export class CodeforcesUserNotFoundError extends Error {
  readonly code = "not_found";
  readonly statusCode = 404;

  constructor(message = "Codeforces user not found.") {
    super(message);
    this.name = "CodeforcesUserNotFoundError";
  }
}

export interface ClassifiedError {
  status: number;
  body: {
    error: string;
    message: string;
  };
}

/**
 * Pure function to classify errors:
 * - Codeforces failures after retry (CodeforcesUnavailableError) -> 503 codeforces_unavailable
 * - Deadline / timeout aborts -> 503 codeforces_unavailable
 * - User not found (CodeforcesUserNotFoundError) -> 404 not_found
 * - Any internal/database/environment error -> 500 server_error ("Something went wrong.")
 */
export function classifyApiError(err: unknown): ClassifiedError {
  if (err instanceof CodeforcesDisabledError) {
    return {
      status: 503,
      body: { error: "codeforces_unavailable", message: CODEFORCES_DISABLED_MESSAGE },
    };
  }

  if (err instanceof CodeforcesUnavailableError) {
    return {
      status: 503,
      body: {
        error: "codeforces_unavailable",
        message: "Codeforces is not responding.",
      },
    };
  }

  if (err instanceof CodeforcesUserNotFoundError) {
    return {
      status: 404,
      body: {
        error: "not_found",
        message: "Codeforces user not found.",
      },
    };
  }

  // 50-second deadline abort
  if (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  ) {
    return {
      status: 503,
      body: {
        error: "codeforces_unavailable",
        message: "Codeforces is not responding.",
      },
    };
  }

  // All other errors: missing env vars, Supabase DB failures, etc. -> 500 server_error
  return {
    status: 500,
    body: {
      error: "server_error",
      message: "Something went wrong.",
    },
  };
}

/**
 * Safe server-side error logging: logs error name and message only, never secrets.
 */
export function logServerError(err: unknown): void {
  if (err instanceof Error) {
    console.error(`[Server Error] ${err.name}: ${err.message}`);
  } else {
    console.error(`[Server Error] Unknown error:`, String(err));
  }
}

export interface CfFetchOptions {
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
  signal?: AbortSignal;
  throttleFn?: () => Promise<boolean>;
  skipThrottle?: boolean;
  /** Per-attempt timeout covering headers and body. */
  timeoutMs?: number;
}

/**
 * No Codeforces request may hang a function. Two attempts plus the retry delay and
 * a full throttle wait (10 s) stay inside the 60 s maxDuration.
 */
export const CF_ATTEMPT_TIMEOUT_MS = 20_000;

/** The caller's deadline (if any) combined with this attempt's timeout. */
export function buildAttemptSignal(callerSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
}

/**
 * HTTP wrapper for Codeforces API.
 * Rules:
 * - Only Codeforces host is fetched (SSRF safeguard).
 * - All outbound calls await the global throttle (15.4) before execution.
 * - HTTP 200 with {"status":"FAILED"} is an ERROR.
 * - HTTP 503 is an ERROR.
 * - Retry ONCE after ~2.5s, then throw CodeforcesUnavailableError (HTTP 503).
 * - User not found immediately throws CodeforcesUserNotFoundError (HTTP 404, no retry).
 * - Never returns stale data.
 */
export async function cfFetch<T>(
  url: string,
  options?: CfFetchOptions
): Promise<T> {
  const parsedUrl = new URL(url);
  if (parsedUrl.hostname !== "codeforces.com") {
    throw new Error(`SSRF guard blocked request to invalid host: ${parsedUrl.hostname}`);
  }

  // Kill-switch chokepoint: no outbound Codeforces request while PLATFORM_CODEFORCES=off.
  if (!isCodeforcesEnabled()) {
    throw new CodeforcesDisabledError();
  }

  const fetcher = options?.fetchFn ?? fetch;
  const retryDelay = options?.retryDelayMs ?? 2500;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const tThrottleStart = performance.now();
      // Enforce global throttle before every outbound Codeforces request
      if (!options?.skipThrottle) {
        const throttleAcquirer = options?.throttleFn ?? acquireGlobalThrottle;
        const acquired = await throttleAcquirer();
        if (!acquired) {
          throw new CodeforcesUnavailableError("Codeforces throttle is busy. Please try again shortly.");
        }
      }
      const throttleWaitMs = Math.round(performance.now() - tThrottleStart);

      const requestHeaders: Record<string, string> = {
        Accept: "application/json",
        "User-Agent": "CpLore/1.0",
        "Accept-Encoding": "gzip, deflate, br",
      };

      console.log(`[CF_REQ_HEADERS]`, JSON.stringify(requestHeaders));

      const tFetchStart = performance.now();
      // A timeout (TimeoutError) is retried once like any other failure; the caller's own
      // deadline abort (AbortError) is not retried (see the catch below).
      const response = await fetcher(url, {
        signal: buildAttemptSignal(options?.signal, options?.timeoutMs ?? CF_ATTEMPT_TIMEOUT_MS),
        headers: requestHeaders,
      });
      const ttfbMs = Math.round(performance.now() - tFetchStart);

      const contentEncoding = response.headers?.get ? (response.headers.get("content-encoding") || "none") : "none";
      console.log(`[CF_RES_ENCODING]`, contentEncoding);

      const tDownloadStart = performance.now();
      let bodyText = "";
      let json: { status?: string; comment?: string; result?: unknown } | null = null;

      if (typeof response.text === "function") {
        bodyText = await response.text();
      } else if (typeof response.json === "function") {
        json = await response.json();
        bodyText = JSON.stringify(json);
      }
      const downloadMs = Math.round(performance.now() - tDownloadStart);

      const decodedBytes = Buffer.byteLength(bodyText, "utf8");
      const wireBytes = response.headers?.get && response.headers.get("content-length")
        ? parseInt(response.headers.get("content-length")!, 10)
        : decodedBytes;

      const tParseStart = performance.now();
      if (!json && bodyText) {
        try {
          json = JSON.parse(bodyText);
        } catch {
          // Response is not JSON
        }
      }
      const jsonParseMs = Math.round(performance.now() - tParseStart);

      console.log(`[CF_METRICS]`, JSON.stringify({
        url: new URL(url).pathname,
        throttleWaitMs,
        ttfbMs,
        downloadMs,
        contentEncoding,
        wireBytes,
        decodedBytes,
        jsonParseMs,
      }));

      // Exact not-found reply observed from live Codeforces API curl:
      // user.info: {"status":"FAILED","comment":"handles: User with handle <handle> not found"}
      // user.status: {"status":"FAILED","comment":"handle: User with handle <handle> not found"}
      // user.rating: {"status":"FAILED","comment":"handle: User <handle> not found"}
      // Only these specific responses become CodeforcesUserNotFoundError (HTTP 404, zero retries).
      const isUserNotFound =
        json?.status === "FAILED" &&
        typeof json.comment === "string" &&
        /^handles?:\s*User (?:with handle )?.* not found$/i.test(json.comment.trim());

      if (isUserNotFound) {
        throw new CodeforcesUserNotFoundError(json!.comment!);
      }

      if (response.status === 503) {
        throw new Error("HTTP 503 Service Unavailable");
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      if (json?.status === "FAILED") {
        throw new Error(`Codeforces API FAILED: ${json.comment ?? "Unknown error"}`);
      }

      if (json?.status === "OK") {
        return json.result as T;
      }

      throw new Error("Invalid response format from Codeforces");
    } catch (err: unknown) {
      // User not found should not retry; fail immediately with 404
      if (err instanceof CodeforcesUserNotFoundError) {
        throw err;
      }

      // Throttle failure should not retry (throttle already polled for 10s)
      if (err instanceof CodeforcesUnavailableError && err.message.includes("throttle is busy")) {
        throw err;
      }

      // Deadline abort should not retry
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        throw err;
      }

      lastError = err;
      if (attempt === 1) {
        if (retryDelay > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelay));
        }
      }
    }
  }

  throw new CodeforcesUnavailableError(
    lastError instanceof Error ? lastError.message : "Codeforces is not responding."
  );
}

