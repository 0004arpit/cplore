import crypto from "crypto";

/**
 * Generates a cryptographically random URL-safe token for Telegram linking.
 */
export function generateLinkToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/**
 * Computes deterministic SHA-256 hex digest for storage in telegram_link_tokens.token_hash.
 */
export function hashLinkToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Checks if token is expired based on expiresAt ISO string and current timestamp.
 */
export function isTokenExpired(expiresAt: string, nowMs: number): boolean {
  const expMs = Date.parse(expiresAt);
  if (Number.isNaN(expMs)) return true;
  return expMs <= nowMs;
}

/**
 * Builds Telegram deep-link URL: https://t.me/<botUsername>?start=<token>.
 * Strips leading '@' if present on botUsername.
 */
export function buildTelegramDeepLink(
  botUsername: string,
  token: string
): string {
  const cleanUsername = botUsername.trim().replace(/^@/, "");
  return `https://t.me/${cleanUsername}?start=${encodeURIComponent(token)}`;
}
