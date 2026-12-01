import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

const calls: Array<[string, string, unknown]> = [];
vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = (col: string, val: unknown) => {
        calls.push([table, `eq:${col}`, val]);
        return b;
      };
      b.ilike = (col: string, val: unknown) => {
        calls.push([table, `ilike:${col}`, val]);
        return b;
      };
      b.maybeSingle = async () => ({ data: null, error: null });
      return b;
    },
  }),
}));

import { sendFriendRequest } from "../lib/social/service";

describe("friend lookup uses an exact, lowercase handle match", () => {
  it("never uses ILIKE, so '_' is not a wildcard", async () => {
    const res = await sendFriendRequest("11111111-1111-4111-8111-111111111111", "  Some_User ");
    expect(res.status).toBe(404);
    expect(calls).toContainEqual(["linked_handles", "eq:handle", "some_user"]);
    expect(calls.some(([, op]) => op.startsWith("ilike"))).toBe(false);
  });
});
