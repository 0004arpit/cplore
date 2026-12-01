import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("server-only", () => ({}));

const adminFrom = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({ from: adminFrom }),
}));

import { isCodeforcesEnabled, FLAGS } from "../lib/flags";
import {
  cfFetch,
  classifyApiError,
  CodeforcesDisabledError,
  CodeforcesUnavailableError,
  CODEFORCES_DISABLED_MESSAGE,
} from "../lib/providers/codeforces/client";
import { fetchAnalyzerPhase1, fetchAnalyzerPhase2 } from "../lib/analyzer/service";
import { POST as tickPost } from "../app/api/cron/tick/route";

afterEach(() => {
  delete process.env.PLATFORM_CODEFORCES;
  delete process.env.CRON_SECRET;
  adminFrom.mockReset();
});

describe("PLATFORM_CODEFORCES kill-switch", () => {
  it("is on by default and with 'on'; only 'off' (any case, trimmed) turns it off", () => {
    expect(isCodeforcesEnabled()).toBe(true);
    process.env.PLATFORM_CODEFORCES = "on";
    expect(isCodeforcesEnabled()).toBe(true);
    process.env.PLATFORM_CODEFORCES = " OFF ";
    expect(isCodeforcesEnabled()).toBe(false);
    expect(FLAGS.PLATFORM_CODEFORCES).toBe(false);
  });

  it("cfFetch refuses before the throttle or any network call when off", async () => {
    process.env.PLATFORM_CODEFORCES = "off";
    const fetchFn = vi.fn();
    const throttleFn = vi.fn(async () => true);
    await expect(
      cfFetch("https://codeforces.com/api/user.info?handles=tourist", { fetchFn, throttleFn })
    ).rejects.toBeInstanceOf(CodeforcesDisabledError);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(throttleFn).not.toHaveBeenCalled();
  });

  it("the disabled error is a CodeforcesUnavailableError and classifies to 503", () => {
    const err = new CodeforcesDisabledError();
    expect(err).toBeInstanceOf(CodeforcesUnavailableError);
    expect(classifyApiError(err)).toEqual({
      status: 503,
      body: { error: "codeforces_unavailable", message: CODEFORCES_DISABLED_MESSAGE },
    });
  });

  it("analyzer Phase 1 and Phase 2 answer 503 without reading the cache", async () => {
    process.env.PLATFORM_CODEFORCES = "off";
    const p1 = await fetchAnalyzerPhase1("tourist", "203.0.113.30");
    expect(p1).toMatchObject({ success: false, status: 503, error: "codeforces_unavailable" });
    const p2 = await fetchAnalyzerPhase2("tourist", undefined, "203.0.113.30");
    expect(p2).toMatchObject({ success: false, status: 503 });
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it("cron tick skips Codeforces work but still runs housekeeping when off", async () => {
    process.env.PLATFORM_CODEFORCES = "off";
    process.env.CRON_SECRET = "test-cron-secret-0123456789";
    const touched: string[] = [];
    adminFrom.mockImplementation((table: string) => {
      touched.push(table);
      return { delete: () => ({ lt: async () => ({ error: null }) }) };
    });

    const res = await tickPost(
      new Request("http://localhost:3000/api/cron/tick", {
        method: "POST",
        headers: { authorization: "Bearer test-cron-secret-0123456789" },
      }) as never
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", codeforces: "disabled" });
    expect(touched.sort()).toEqual(["handle_challenges", "notifications_sent", "telegram_link_tokens"]);
  });
});
