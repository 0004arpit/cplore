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

export const friendRespondSchema = z.object({
  action: z.enum(["accept", "decline"]),
});
export type FriendRespondInput = z.infer<typeof friendRespondSchema>;

export const privacyUpdateSchema = z.object({
  is_public: z.boolean(),
});
export type PrivacyUpdateInput = z.infer<typeof privacyUpdateSchema>;
