/**
 * Auth and URL security helpers for CpLore Phase 4.
 */

/**
 * Sanitizes a redirect destination URL to prevent open-redirect attacks.
 * Allowed: relative paths starting with a single '/' (e.g., '/cf/tourist', '/settings').
 * Disallowed: '//', 'http:', 'https:', backslashes, colons, control characters, whitespace.
 * Fallback: '/'
 */
export function sanitizeNextRedirect(next: string | null | undefined): string {
  if (!next || typeof next !== "string") {
    return "/";
  }

  // Reject any control characters or whitespace anywhere in the string
  if (/[\x00-\x20\x7F]/.test(next)) {
    return "/";
  }

  // Must start with exactly one '/' and NOT '//' or '/\'
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/";
  }

  // Reject any backslashes or colons anywhere (prevents protocol injection e.g. /http:, /javascript:, etc.)
  if (next.includes("\\") || next.includes(":")) {
    return "/";
  }

  return next;
}

/**
 * Validates that user signed in within the allowed time window (default 10 minutes = 600,000 ms).
 * Safeguard against stolen idle sessions.
 */
export function isRecentSignIn(
  lastSignInAt: string | null | undefined,
  nowMs: number,
  maxAgeMs: number = 600000
): boolean {
  if (!lastSignInAt || typeof lastSignInAt !== "string") {
    return false;
  }

  const signInMs = Date.parse(lastSignInAt);
  if (Number.isNaN(signInMs)) {
    return false;
  }

  // Must not be in the future (with 5s clock skew grace), and must not exceed maxAgeMs
  const age = nowMs - signInMs;
  if (age < -5000) {
    return false;
  }

  return age <= maxAgeMs;
}

/**
 * Origin/CSRF validation for state-changing route handlers.
 */
export function isSameOrigin(
  requestOrigin: string | null | undefined,
  expectedOrigin: string
): boolean {
  if (!requestOrigin || typeof requestOrigin !== "string") {
    return false;
  }

  try {
    const reqUrl = new URL(requestOrigin);
    const expUrl = new URL(expectedOrigin);
    return reqUrl.origin === expUrl.origin;
  } catch {
    return false;
  }
}
