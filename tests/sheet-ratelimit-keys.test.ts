import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "cl14-user" } } })) },
  })),
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: () => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: null, error: null }); // no set -> 404
      return b;
    },
  }),
}));

import { POST as verifyPost } from "../app/api/sheets/[id]/verify/route";

describe("sheet rate limits are per user + action, not per sheet id", () => {
  beforeEach(() => {
    process.env.FEATURE_SHEETS = "true";
    delete process.env.UPSTASH_REDIS_REST_URL;
  });

  it("30 verifies spread over 30 different sheet ids exhaust ONE budget", async () => {
    const statuses: number[] = [];
    for (let id = 1; id <= 31; id++) {
      const res = await verifyPost(
        new Request(`http://localhost:3000/api/sheets/${id}/verify`, {
          method: "POST",
          headers: { origin: "http://localhost:3000" },
        }),
        { params: Promise.resolve({ id: String(id) }) }
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 30).every((s) => s === 404)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});
