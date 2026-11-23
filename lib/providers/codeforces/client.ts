export class CodeforcesUnavailableError extends Error {
  readonly code = "codeforces_unavailable";
  readonly statusCode = 503;

  constructor(message = "Codeforces is not responding.") {
    super(message);
    this.name = "CodeforcesUnavailableError";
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
 * Pure function to classify errors per Phase 1 spec & Task 3 requirements:
 * - Codeforces failures after retry (CodeforcesUnavailableError) -> 503 codeforces_unavailable
 * - Deadline / timeout aborts -> 503 codeforces_unavailable
 * - User not found (CodeforcesUserNotFoundError) -> 404 not_found
 * - Any internal/database/environment error -> 500 server_error ("Something went wrong.")
 */
export function classifyApiError(err: unknown): ClassifiedError {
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

  // 50-second deadline abort per owner decision d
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
}

/**
 * HTTP wrapper for Codeforces API.
 * Rules:
 * - Only Codeforces host is fetched (SSRF safeguard).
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

  const fetcher = options?.fetchFn ?? fetch;
  const retryDelay = options?.retryDelayMs ?? 2500;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      console.log(`[CF_CALL] ${new URL(url).pathname}`);
      const response = await fetcher(url, {
        signal: options?.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "CpLore/1.0",
        },
      });

      // Try to inspect JSON body
      let json: { status?: string; comment?: string; result?: unknown } | null = null;
      try {
        json = await response.json();
      } catch {
        // Response is not JSON
      }

      // Exact not-found reply observed from live Codeforces API curl:
      // {"status":"FAILED","comment":"handles: User with handle <handle> not found"}
      // Only this specific response becomes CodeforcesUserNotFoundError (HTTP 404, zero retries).
      const isUserNotFound =
        json?.status === "FAILED" &&
        typeof json.comment === "string" &&
        /^handles:\s*User with handle .* not found$/i.test(json.comment.trim());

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

