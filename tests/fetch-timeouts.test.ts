import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  cfFetch,
  buildAttemptSignal,
  CodeforcesUnavailableError,
} from "../lib/providers/codeforces/client";
import { sendTelegramMessage } from "../lib/telegram/client";

/** A fetch that never answers until its signal aborts. */
function hangingFetch() {
  return vi.fn(
    (_url: unknown, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      })
  );
}

describe("outbound fetch timeouts", () => {
  it("cfFetch always passes an AbortSignal, even when the caller gives none", async () => {
    const fetchFn = vi.fn(async (_url: unknown, init?: { signal?: AbortSignal }) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response(JSON.stringify({ status: "OK", result: [] }), { status: 200 });
    });
    await cfFetch("https://codeforces.com/api/user.rating?handle=tourist", {
      fetchFn: fetchFn as unknown as typeof fetch,
      skipThrottle: true,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("a hung Codeforces call times out, is retried once, then raises codeforces_unavailable", async () => {
    const fetchFn = hangingFetch();
    const started = Date.now();
    await expect(
      cfFetch("https://codeforces.com/api/user.rating?handle=tourist", {
        fetchFn: fetchFn as unknown as typeof fetch,
        skipThrottle: true,
        retryDelayMs: 0,
        timeoutMs: 30,
      })
    ).rejects.toBeInstanceOf(CodeforcesUnavailableError);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("the caller's deadline abort is still not retried", async () => {
    const fetchFn = hangingFetch();
    const deadline = new AbortController();
    setTimeout(() => deadline.abort(), 20);
    await expect(
      cfFetch("https://codeforces.com/api/user.status?handle=tourist", {
        fetchFn: fetchFn as unknown as typeof fetch,
        skipThrottle: true,
        retryDelayMs: 0,
        timeoutMs: 10_000,
        signal: deadline.signal,
      })
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("buildAttemptSignal aborts on whichever fires first", async () => {
    const caller = new AbortController();
    const s = buildAttemptSignal(caller.signal, 10_000);
    caller.abort();
    expect(s.aborted).toBe(true);
    const t = buildAttemptSignal(undefined, 10);
    await new Promise((r) => setTimeout(r, 40));
    expect(t.aborted).toBe(true);
  });

  it("a hung Telegram call returns ok:false instead of stalling", async () => {
    const res = await sendTelegramMessage(1, "hi", {
      botToken: "test-token",
      fetchFn: hangingFetch() as unknown as typeof fetch,
      timeoutMs: 30,
    });
    expect(res.ok).toBe(false);
    expect(res.blocked).toBe(false);
  });
});
