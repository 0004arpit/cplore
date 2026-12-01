/**
 * Pure friend-list shaping: a friend who is not public keeps the
 * friendship row, but their Codeforces handle and display name (the Google full name) are
 * hidden from everyone else.
 */

export interface FriendshipRow {
  user_id: string;
  friend_id: string;
  status: string;
  created_at: string;
}

export interface FriendSummary {
  userId: string;
  handle: string | null;
  displayName: string | null;
  isPublic: boolean;
  status: "pending" | "accepted";
  direction: "incoming" | "outgoing";
  createdAt: string;
}

export interface FriendProfileInfo {
  displayName: string | null;
  isPublic: boolean;
}

export function buildFriendSummary(
  row: FriendshipRow,
  viewerId: string,
  profiles: Map<string, FriendProfileInfo>,
  handles: Map<string, string>
): FriendSummary {
  const isSender = row.user_id === viewerId;
  const otherId = isSender ? row.friend_id : row.user_id;
  const profile = profiles.get(otherId);
  const isPublic = profile?.isPublic === true;

  return {
    userId: otherId,
    handle: isPublic ? handles.get(otherId) || null : null,
    displayName: isPublic ? profile?.displayName || null : null,
    isPublic,
    status: row.status as "pending" | "accepted",
    direction: isSender ? "outgoing" : "incoming",
    createdAt: row.created_at,
  };
}
