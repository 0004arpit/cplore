import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "or", "order", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => {
        if (table === "linked_handles") return { data: { user_id: B, handle: "bob" }, error: null };
        if (table === "profiles") return { data: { is_public: true }, error: null };
        return { data: null, error: null }; // no existing friendship seen (race window)
      };
      b.insert = async () => ({ data: null, error: { code: "23505", message: "duplicate key value" } });
      return b;
    },
  }),
}));

import { sendFriendRequest } from "../lib/social/service";

describe("concurrent A->B / B->A friend requests", () => {
  it("the request that loses the unique-pair race gets 409, not 500", async () => {
    const res = await sendFriendRequest(A, "bob");
    expect(res.status).toBe(409);
    expect(res.error).toMatch(/already exists/);
  });
});
