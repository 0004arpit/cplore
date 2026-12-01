import { z } from "zod";

export const handleRegex = /^[A-Za-z0-9_.-]{3,24}$/;

export const friendRequestSchema = z.object({
  handle: z
    .string()
    .trim()
    .regex(
      handleRegex,
      "Handle must be 3-24 characters containing only letters, numbers, hyphens, underscores, or periods."
    ),
});
export type FriendRequestInput = z.infer<typeof friendRequestSchema>;

/**
 * Path parameter for /api/social/friends/[id] routes: the other user's auth UUID.
 * Strict validation prevents PostgREST filter injection.
 */
export const friendIdParamSchema = z.uuid();

export const friendRespondSchema = z.object({
  action: z.enum(["accept", "decline"]),
});
export type FriendRespondInput = z.infer<typeof friendRespondSchema>;

export const privacyUpdateSchema = z.object({
  is_public: z.boolean(),
});
export type PrivacyUpdateInput = z.infer<typeof privacyUpdateSchema>;
