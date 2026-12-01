import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

/** Per-test behaviour of the fake admin client, keyed by "table.op". */
let failOps = new Set<string>();
let readRows: Record<string, unknown> = {};
const writes: Array<{ table: string; op: string; payload?: unknown; options?: unknown }> = [];

function tableBuilder(table: string) {
  let op = "select";
  const b: Record<string, unknown> = {};
  const result = () =>
    failOps.has(`${table}.${op}`)
      ? { data: null, error: { message: `${table}.${op} failed` } }
      : { data: op === "select" ? readRows[table] ?? null : null, error: null };
  b.select = () => b;
  b.eq = () => b;
  b.lt = () => b;
  for (const m of ["insert", "update", "delete", "upsert"]) {
    b[m] = (payload?: unknown, options?: unknown) => {
      op = m;
      writes.push({ table, op: m, payload, options });
      return b;
    };
  }
  b.maybeSingle = async () => result();
  b.then = (resolve: (v: unknown) => unknown) => resolve(result());
  return b;
}

vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({ from: (t: string) => tableBuilder(t), rpc: async () => ({ error: null }) }),
}));

let userId = "w-user";
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: userId } } })) },
  })),
}));

const cfFetchMock = vi.fn();
vi.mock("@/lib/providers/codeforces/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/providers/codeforces/client")>();
  return { ...actual, cfFetch: (...a: unknown[]) => cfFetchMock(...a) };
});

const telegramSent: string[] = [];
vi.mock("@/lib/telegram/client", () => ({
  sendTelegramMessage: vi.fn(async (_chat: number, text: string) => {
    telegramSent.push(text);
    return { ok: true };
  }),
}));

import { POST as challengePost } from "../app/api/handle/challenge/route";
import { POST as verifyPost } from "../app/api/handle/verify/route";
import { POST as handleUnlink } from "../app/api/handle/unlink/route";
import { POST as telegramWebhook } from "../app/api/telegram/route";

let ipCounter = 0;
const post = (path: string, body: unknown = {}) =>
  new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
      "x-forwarded-for": `198.51.100.${++ipCounter}`,
    },
    body: JSON.stringify(body),
  });

describe("Supabase write errors are no longer ignored", () => {
  beforeEach(() => {
    failOps = new Set();
    readRows = {};
    writes.length = 0;
    telegramSent.length = 0;
    cfFetchMock.mockReset();
    userId = `w-user-${Math.random()}`;
    process.env.TELEGRAM_WEBHOOK_SECRET = "s".repeat(32);
  });

  it("challenge: one upsert on (user_id, platform) that never writes attempts/blocked_until", async () => {
    const res = await challengePost(post("/api/handle/challenge", { handle: "Tourist" }));
    expect(res.status).toBe(200);
    const up = writes.filter((w) => w.table === "handle_challenges");
    expect(up).toHaveLength(1);
    expect(up[0].op).toBe("upsert");
    expect(up[0].options).toEqual({ onConflict: "user_id,platform" });
    expect(Object.keys(up[0].payload as object).sort()).toEqual(
      ["code", "created_at", "expires_at", "handle", "platform", "user_id"]
    );
  });

  it("challenge: an upsert error is a 500, not a code that was never stored", async () => {
    failOps.add("handle_challenges.upsert");
    const res = await challengePost(post("/api/handle/challenge", { handle: "tourist" }));
    expect(res.status).toBe(500);
  });

  it("unlink: a delete error is a 500, not success", async () => {
    failOps.add("linked_handles.delete");
    expect((await handleUnlink(post("/api/handle/unlink"))).status).toBe(500);
  });

  it("verify: if the failed-attempt counter cannot be saved, answer 500 (fail closed)", async () => {
    readRows.handle_challenges = {
      id: 1,
      user_id: userId,
      platform: "codeforces",
      handle: "tourist",
      code: "cplore-ABCDEF",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      attempts: 0,
      blocked_until: null,
    };
    cfFetchMock.mockResolvedValue([{ handle: "tourist", firstName: "no code here" }]);
    failOps.add("handle_challenges.update");
    expect((await verifyPost(post("/api/handle/verify"))).status).toBe(500);
  });

  it("telegram /stop: a failed update is reported, never confirmed as 'turned off'", async () => {
    readRows.telegram_links = { user_id: "u" };
    failOps.add("profiles.update");
    const req = new Request("http://localhost:3000/api/telegram", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": "s".repeat(32), "content-type": "application/json" },
      body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: 5, type: "private" }, text: "/stop" } }),
    });
    expect((await telegramWebhook(req)).status).toBe(200);
    expect(telegramSent).toHaveLength(1);
    expect(telegramSent[0]).toMatch(/Could not turn alerts off/);
  });
});
