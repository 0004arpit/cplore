import crypto from "crypto";

export interface CodeforcesProfileNames {
  firstName?: string;
  lastName?: string;
  organization?: string;
}

export interface VerificationChallengeRecord {
  id?: number;
  user_id: string;
  platform: string;
  handle: string;
  code: string;
  expires_at: string;
  attempts: number;
  blocked_until: string | null;
  created_at?: string;
}

/**
 * Generates a one-time verification challenge code.
 * Example: cplore-8F3KQ2
 */
export function generateChallengeCode(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // Crockford base32 (unambiguous uppercase)
  const bytes = crypto.randomBytes(6);
  let code = "cplore-";
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

/**
 * Checks if code is present in firstName, lastName, or organization.
 * Case-insensitive comparison is used so mobile keyboard auto-capitalization does not fail.
 */
export function matchesChallengeCode(
  profile: CodeforcesProfileNames | null | undefined,
  code: string
): boolean {
  if (!profile || !code) return false;
  const target = code.trim().toLowerCase();
  if (!target) return false;

  const fn = (profile.firstName || "").toLowerCase();
  const ln = (profile.lastName || "").toLowerCase();
  const org = (profile.organization || "").toLowerCase();

  return fn.includes(target) || ln.includes(target) || org.includes(target);
}

/**
 * Evaluates whether a verification attempt is allowed based on block and expiry state.
 */
export function evaluateVerificationAttempt(
  challenge: {
    expires_at: string;
    attempts: number;
    blocked_until: string | null;
  },
  nowMs: number
): { allowed: boolean; reason?: "blocked" | "expired"; blockedUntil?: string } {
  if (challenge.blocked_until) {
    const blockMs = Date.parse(challenge.blocked_until);
    if (!Number.isNaN(blockMs) && blockMs > nowMs) {
      return {
        allowed: false,
        reason: "blocked",
        blockedUntil: challenge.blocked_until,
      };
    }
  }

  const expMs = Date.parse(challenge.expires_at);
  if (Number.isNaN(expMs) || expMs <= nowMs) {
    return { allowed: false, reason: "expired" };
  }

  return { allowed: true };
}

/**
 * Computes next failure state: increments attempts, and on >= 5 sets blocked_until = now + 15 min.
 */
export function computeNextFailureState(
  currentAttempts: number,
  nowMs: number
): { attempts: number; blockedUntil: string | null } {
  const attempts = currentAttempts + 1;
  let blockedUntil: string | null = null;
  if (attempts >= 5) {
    blockedUntil = new Date(nowMs + 15 * 60 * 1000).toISOString();
  }
  return { attempts, blockedUntil };
}
