export class CodeforcesUnavailableError extends Error {
  readonly code = "codeforces_unavailable";
  readonly statusCode = 503;

  constructor(message = "Codeforces is not responding.") {
    super(message);
    this.name = "CodeforcesUnavailableError";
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
      const response = await fetcher(url, {
        signal: options?.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "CpLore/1.0",
        },
      });

      if (response.status === 503) {
        throw new Error("HTTP 503 Service Unavailable");
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const json = await response.json();
      if (json.status === "FAILED") {
        throw new Error(`Codeforces API FAILED: ${json.comment ?? "Unknown error"}`);
      }

      if (json.status === "OK") {
        return json.result as T;
      }

      throw new Error("Invalid response format from Codeforces");
    } catch (err: unknown) {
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
