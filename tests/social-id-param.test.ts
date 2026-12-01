import { describe, it, expect } from "vitest";
import { friendIdParamSchema } from "../lib/social/schemas";

describe("friendIdParamSchema (PostgREST filter injection guard)", () => {
  it("accepts a real Supabase auth user id (UUID v4)", () => {
    expect(friendIdParamSchema.safeParse("3f2b8c1e-9a4d-4e6b-8f1a-2c3d4e5f6a7b").success).toBe(true);
  });

  it("rejects the .or() injection payload", () => {
    const payload =
      "00000000-0000-0000-0000-000000000000),user_id.not.is.null,and(user_id.eq.00000000-0000-0000-0000-000000000000";
    expect(friendIdParamSchema.safeParse(payload).success).toBe(false);
  });

  it("rejects PostgREST filter metacharacters and non-uuid strings", () => {
    for (const bad of ["", "abc", "1", "x,y", "a)b", "3f2b8c1e-9a4d-4e6b-8f1a-2c3d4e5f6a7b,", " 3f2b8c1e-9a4d-4e6b-8f1a-2c3d4e5f6a7b"]) {
      expect(friendIdParamSchema.safeParse(bad).success).toBe(false);
    }
  });
});
