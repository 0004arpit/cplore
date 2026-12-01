import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

let userCounter = 0;
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      // Every request is a DIFFERENT account, so only a per-IP limit can stop the burst.
      getUser: vi.fn(async () => ({ data: { user: { id: `user-${++userCounter}` } } })),
    },
  })),
}));

function chain(result: unknown) {
  const proxy: Record<string, unknown> = {};
  const handler = () => proxy;
  for (const m of ["select", "eq", "update", "insert", "upsert", "delete"]) proxy[m] = handler;
  proxy.maybeSingle = async () => result;
  proxy.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return proxy;
}

vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({ from: () => chain({ data: null, error: null }) }),
}));

import { POST as verifyPost } from "../app/api/handle/verify/route";
import { POST as challengePost } from "../app/api/handle/challenge/route";

function req(path: string, ip: string, body: unknown = {}) {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("per-IP limits on handle verification", () => {
  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.VERCEL;
  });

  it("verify: 10 per hour per IP even when every request is a different account", async () => {
    const ip = "203.0.113.10";
    for (let i = 0; i < 10; i++) {
      const res = await verifyPost(req("/api/handle/verify", ip));
      expect(res.status).toBe(404); // no pending challenge: passes both limits
    }
    const blocked = await verifyPost(req("/api/handle/verify", ip));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);

    // A different IP is unaffected.
    const other = await verifyPost(req("/api/handle/verify", "203.0.113.11"));
    expect(other.status).toBe(404);
  });

  it("challenge: 10 per minute per IP alongside the per-user limit", async () => {
    const ip = "203.0.113.20";
    for (let i = 0; i < 10; i++) {
      const res = await challengePost(req("/api/handle/challenge", ip, {}));
      expect(res.status).toBe(400); // missing handle: passes both limits
    }
    const blocked = await challengePost(req("/api/handle/challenge", ip, {}));
    expect(blocked.status).toBe(429);
  });
});
