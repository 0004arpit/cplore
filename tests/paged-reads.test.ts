import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

/** Fake PostgREST table: unranged reads are capped at 1000 rows, like the real project. */
const CAP = 1000;
const tables: Record<string, Array<Record<string, unknown>>> = {};
const orderedTables = new Set<string>();

function builder(table: string) {
  const rows = () => tables[table] ?? [];
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "or", "in", "gte", "not"]) b[m] = () => b;
  b.order = () => {
    orderedTables.add(table);
    return b;
  };
  b.range = async (from: number, to: number) => ({
    data: rows().slice(from, Math.min(to + 1, from + CAP)),
    error: null,
  });
  b.maybeSingle = async () => ({ data: rows()[0] ?? null, error: null });
  b.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows().slice(0, CAP), error: null });
  return b;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u-1", email: "e", created_at: "c" } } })) },
    from: (t: string) => builder(t),
  })),
}));

import { GET as notesGet } from "../app/api/notes/route";
import { GET as exportGet } from "../app/api/account/export/route";

function seed(table: string, n: number) {
  tables[table] = Array.from({ length: n }, (_, i) => ({ problem_id: `cf:${i}:A`, i }));
}

describe("Paged reads past the 1000-row PostgREST cap", () => {
  beforeEach(() => {
    for (const k of Object.keys(tables)) delete tables[k];
    orderedTables.clear();
  });

  it("GET /api/notes returns all 2500 notes, with a deterministic order", async () => {
    seed("problem_notes", 2500);
    const res = await notesGet();
    const body = await res.json();
    expect(body.notes).toHaveLength(2500);
    expect(orderedTables.has("problem_notes")).toBe(true);
  });

  it("GET /api/account/export includes every row of every multi-row table", async () => {
    seed("problem_notes", 1500);
    seed("user_problem_stats", 3200);
    seed("filter_presets", 3);
    seed("friendships", 1001);
    seed("badges", 4);
    tables.profiles = [{ id: "u-1" }];
    tables.linked_handles = [];
    tables.telegram_links = [];

    const res = await exportGet();
    expect(res.status).toBe(200);
    const body = JSON.parse(await res.text());
    expect(body.problem_notes).toHaveLength(1500);
    expect(body.user_problem_stats).toHaveLength(3200);
    expect(body.friendships).toHaveLength(1001);
    expect(body.filter_presets).toHaveLength(3);
    expect(body.badges).toHaveLength(4);
    for (const t of ["problem_notes", "user_problem_stats", "filter_presets", "friendships", "badges"]) {
      expect(orderedTables.has(t)).toBe(true);
    }
  });
});
