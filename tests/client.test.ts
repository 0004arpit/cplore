import { describe, it, expect, vi } from "vitest";
import {
  cfFetch,
  CodeforcesUnavailableError,
  CodeforcesUserNotFoundError,
} from "../lib/providers/codeforces/client";

describe("cfFetch pure client wrapper", () => {
  it("blocks non-Codeforces hosts (SSRF safeguard)", async () => {
    await expect(
      cfFetch("https://example.com/api/test")
    ).rejects.toThrow("SSRF guard blocked request to invalid host");
  });

  it("returns result on HTTP 200 with status OK", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ status: "OK", result: [{ id: 1900, name: "Round 900" }] }),
    });

    const result = await cfFetch<Array<{ id: number; name: string }>>(
      "https://codeforces.com/api/contest.list",
      { fetchFn: mockFetch as unknown as typeof fetch, retryDelayMs: 0 }
    );

    expect(result).toEqual([{ id: 1900, name: "Round 900" }]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries once after failure and succeeds on second attempt", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        status: 503,
        ok: false,
        statusText: "Service Unavailable",
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ status: "OK", result: { handle: "tourist" } }),
      });

    const result = await cfFetch<{ handle: string }>(
      "https://codeforces.com/api/user.info?handles=tourist",
      { fetchFn: mockFetch as unknown as typeof fetch, retryDelayMs: 0 }
    );

    expect(result).toEqual({ handle: "tourist" });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("(a) not-found reply throws CodeforcesUserNotFoundError with zero retries", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 400,
      ok: false,
      json: async () => ({
        status: "FAILED",
        comment: "handles: User with handle nonexistent_user not found",
      }),
    });

    await expect(
      cfFetch("https://codeforces.com/api/user.info?handles=nonexistent_user", {
        fetchFn: mockFetch as unknown as typeof fetch,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(CodeforcesUserNotFoundError);

    // Verifies zero retries (called exactly once)
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("(b) FAILED 'limit exceeded' retries once then throws CodeforcesUnavailableError", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ status: "FAILED", comment: "limit exceeded" }),
    });

    await expect(
      cfFetch("https://codeforces.com/api/user.status?handle=tourist", {
        fetchFn: mockFetch as unknown as typeof fetch,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(CodeforcesUnavailableError);

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("(c) HTTP 503 retries once then throws CodeforcesUnavailableError", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 503,
      ok: false,
      statusText: "Service Unavailable",
    });

    await expect(
      cfFetch("https://codeforces.com/api/contest.list", {
        fetchFn: mockFetch as unknown as typeof fetch,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(CodeforcesUnavailableError);

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("(d) any other FAILED comment retries once then throws CodeforcesUnavailableError (NOT 404)", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ status: "FAILED", comment: "contestId: Contest not found" }),
    });

    const promise = cfFetch("https://codeforces.com/api/contest.standings?contestId=999999", {
      fetchFn: mockFetch as unknown as typeof fetch,
      retryDelayMs: 0,
    });

    await expect(promise).rejects.toThrow(CodeforcesUnavailableError);
    await expect(promise).rejects.not.toThrow(CodeforcesUserNotFoundError);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("(e) HTTP 400 whose body is not the not-found reply retries once then throws CodeforcesUnavailableError (NOT 404)", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 400,
      ok: false,
      statusText: "Bad Request",
      json: async () => ({
        status: "FAILED",
        comment: "handles: Invalid handle characters",
      }),
    });

    const promise = cfFetch("https://codeforces.com/api/user.info?handles=***", {
      fetchFn: mockFetch as unknown as typeof fetch,
      retryDelayMs: 0,
    });

    await expect(promise).rejects.toThrow(CodeforcesUnavailableError);
    await expect(promise).rejects.not.toThrow(CodeforcesUserNotFoundError);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

