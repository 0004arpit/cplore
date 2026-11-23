import { describe, it, expect, vi } from "vitest";
import { cfFetch, CodeforcesUnavailableError } from "../lib/providers/codeforces/client";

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

  it("retries once on status FAILED and throws CodeforcesUnavailableError on second failure", async () => {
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

  it("throws CodeforcesUnavailableError when both attempts fail with HTTP 503", async () => {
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
});
