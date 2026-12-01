import { describe, it, expect } from "vitest";
import { buildFriendSummary, FriendProfileInfo } from "../lib/social/friends";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const FRIEND = "22222222-2222-4222-8222-222222222222";

const handles = new Map([[FRIEND, "Tourist"]]);

function profiles(isPublic: boolean): Map<string, FriendProfileInfo> {
  return new Map([[FRIEND, { displayName: "Real Name", isPublic }]]);
}

describe("private friends are masked in the friends list", () => {
  const accepted = { user_id: VIEWER, friend_id: FRIEND, status: "accepted", created_at: "2026-11-01T00:00:00Z" };

  it("shows handle and display name for a public friend", () => {
    const s = buildFriendSummary(accepted, VIEWER, profiles(true), handles);
    expect(s).toMatchObject({ userId: FRIEND, handle: "Tourist", displayName: "Real Name", isPublic: true });
  });

  it("masks handle and display name when the friend is private, keeping the row", () => {
    const s = buildFriendSummary(accepted, VIEWER, profiles(false), handles);
    expect(s).toEqual({
      userId: FRIEND,
      handle: null,
      displayName: null,
      isPublic: false,
      status: "accepted",
      direction: "outgoing",
      createdAt: "2026-11-01T00:00:00Z",
    });
  });

  it("masks when the other profile is missing (treated as not public)", () => {
    const s = buildFriendSummary(accepted, VIEWER, new Map(), handles);
    expect(s.handle).toBeNull();
    expect(s.displayName).toBeNull();
    expect(s.isPublic).toBe(false);
  });

  it("works from either side of the row (incoming request from a private sender)", () => {
    const incoming = { user_id: FRIEND, friend_id: VIEWER, status: "pending", created_at: "2026-11-02T00:00:00Z" };
    const s = buildFriendSummary(incoming, VIEWER, profiles(false), handles);
    expect(s.direction).toBe("incoming");
    expect(s.userId).toBe(FRIEND);
    expect(s.handle).toBeNull();
  });
});
