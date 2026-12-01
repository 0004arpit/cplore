import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const cfFetchMock = vi.fn();
vi.mock("@/lib/providers/codeforces/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/providers/codeforces/client")>();
  return { ...actual, cfFetch: (...args: unknown[]) => cfFetchMock(...args) };
});

const upserts: Array<Record<string, unknown>> = [];
let upsertShouldFail = false;
function chain(result: unknown) {
  const proxy: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) proxy[m] = () => proxy;
  proxy.maybeSingle = async () => result;
  return proxy;
}
vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      if (table === "handle_cache") {
        return {
          upsert: async (row: Record<string, unknown>) => {
            upserts.push(row);
            return upsertShouldFail ? { error: { message: "simulated failure" } } : { error: null };
          },
        };
      }
      return chain({ data: { updated_at: "v1" }, error: null });
    },
  }),
}));

import { selectReusableRating } from "../lib/analyzer/rating-reuse";
import { shouldRefreshRating } from "../lib/providers/codeforces/derivations";
import { fetchAnalyzerPhase2, Phase1Context } from "../lib/analyzer/service";
import type { UserRatingChange } from "../lib/providers/types";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const HISTORY: UserRatingChange[] = [
  { contestId: 1, contestName: "R1", handle: "Tourist", rank: 1, ratingUpdateTimeSeconds: 1, oldRating: 1500, newRating: 1700 },
  { contestId: 2, contestName: "R2", handle: "Tourist", rank: 1, ratingUpdateTimeSeconds: 2, oldRating: 1700, newRating: 1650 },
];
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();

describe("selectReusableRating", () => {
  it("reuses a rating history fetched under 6 hours ago and keeps its timestamp", () => {
    const row = { rating_history: HISTORY, info_fetched_at: hoursAgo(5) };
    const refresh = shouldRefreshRating(row.info_fetched_at, NOW);
    expect(refresh).toBe(false);
    expect(selectReusableRating(row, refresh)).toEqual({ ratingHistory: HISTORY, infoFetchedAt: hoursAgo(5) });
  });

  it("refetches at 6 hours or more", () => {
    const row = { rating_history: HISTORY, info_fetched_at: hoursAgo(6) };
    expect(shouldRefreshRating(row.info_fetched_at, NOW)).toBe(true);
    expect(selectReusableRating(row, true)).toBeNull();
  });

  it("reuses an empty history (unrated user)", () => {
    expect(selectReusableRating({ rating_history: [], info_fetched_at: hoursAgo(1) }, false)?.ratingHistory).toEqual([]);
  });

  it("refetches when there is no usable cached history", () => {
    expect(selectReusableRating(null, false)).toBeNull();
    expect(selectReusableRating({ rating_history: null, info_fetched_at: hoursAgo(1) }, false)).toBeNull();
    expect(selectReusableRating({ not_found: true, rating_history: [], info_fetched_at: hoursAgo(1) }, false)).toBeNull();
    expect(selectReusableRating({ rating_history: HISTORY, info_fetched_at: null }, false)).toBeNull();
  });
});

function makeContext(cachedRow: Record<string, unknown>, shouldRefresh: boolean): Phase1Context {
  const fold = { attended: {}, stats: {}, last_submission_id: 10 };
  return {
    rawHandle: "tourist",
    normalizedHandle: "tourist",
    displayHandle: "Tourist",
    cachedRow,
    shouldRefresh,
    isFullRebuild: false,
    baseFoldState: fold,
    newSubmissions: [],
    persisted: fold,
    full: fold,
    allContests: [],
    allProblems: [],
    now: NOW,
  };
}

describe("fetchAnalyzerPhase2 honours shouldRefresh", () => {
  beforeEach(() => {
    cfFetchMock.mockReset();
    upserts.length = 0;
  });

  it("makes no user.rating call when the cached rating is fresh, and persists the old info_fetched_at", async () => {
    const cachedRow = { rating_history: HISTORY, info_fetched_at: hoursAgo(2), full_rebuilt_at: hoursAgo(30) };
    const res = await fetchAnalyzerPhase2("tourist", makeContext(cachedRow, false));

    expect(cfFetchMock).not.toHaveBeenCalled();
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.profile).toMatchObject({ rating: 1650, maxRating: 1700 });
      expect(res.data.ratingChanges).toEqual({ "cf:1": 200, "cf:2": -50 });
    }
    expect(upserts).toHaveLength(1);
    expect(upserts[0].info_fetched_at).toBe(hoursAgo(2));
    expect(upserts[0].fetched_at).toBe(new Date(NOW).toISOString());
  });

  it("calls user.rating when the cached rating is stale, and stamps info_fetched_at now", async () => {
    cfFetchMock.mockResolvedValue(HISTORY);
    const cachedRow = { rating_history: [], info_fetched_at: hoursAgo(7) };
    const res = await fetchAnalyzerPhase2("tourist", makeContext(cachedRow, true));

    expect(cfFetchMock).toHaveBeenCalledTimes(1);
    expect(String(cfFetchMock.mock.calls[0][0])).toContain("/api/user.rating?handle=tourist");
    expect(res.success).toBe(true);
    expect(upserts[0].info_fetched_at).toBe(new Date(NOW).toISOString());
  });
});

describe("a failed handle_cache upsert is reported, not logged as a success", () => {
  it("logs 'handle_cache write failed' when the upsert returns an error", async () => {
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
      errors.push(a.map(String).join(" "));
    });
    const failing = { rating_history: HISTORY, info_fetched_at: hoursAgo(1) };
    upsertShouldFail = true;
    try {
      await fetchAnalyzerPhase2("tourist", makeContext(failing, false));
    } finally {
      upsertShouldFail = false;
      spy.mockRestore();
    }
    expect(errors.some((e) => e.includes("handle_cache write failed"))).toBe(true);
  });
});
