import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

function chain() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "update", "delete", "upsert"]) b[m] = () => b;
  b.maybeSingle = async () => ({ data: null, error: null });
  b.single = async () => ({ data: {}, error: null });
  b.then = (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null });
  return b;
}

let currentUser = "rl-user";
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: currentUser } } })) },
    from: () => chain(),
  })),
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => ({ from: () => chain() }) }));

import { GET as profileGet } from "../app/api/account/profile/route";
import { POST as handleUnlink } from "../app/api/handle/unlink/route";
import { POST as telegramUnlink } from "../app/api/telegram/unlink/route";

const post = (path: string) =>
  new Request(`http://localhost:3000${path}`, { method: "POST", headers: { origin: "http://localhost:3000" } });

async function statuses(n: number, call: () => Promise<Response>) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((await call()).status);
  return out;
}

describe("per-user limits on profile and unlink routes", () => {
  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it("GET /api/account/profile: 60 per minute", async () => {
    currentUser = "rl-profile";
    const s = await statuses(61, () => profileGet());
    expect(s.slice(0, 60).every((c) => c === 200)).toBe(true);
    expect(s[60]).toBe(429);
  });

  it("POST /api/handle/unlink: 10 per minute", async () => {
    currentUser = "rl-handle-unlink";
    const s = await statuses(11, () => handleUnlink(post("/api/handle/unlink")));
    expect(s.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(s[10]).toBe(429);
  });

  it("POST /api/telegram/unlink: 10 per minute", async () => {
    currentUser = "rl-telegram-unlink";
    const s = await statuses(11, () => telegramUnlink(post("/api/telegram/unlink")));
    expect(s.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(s[10]).toBe(429);
  });
});
