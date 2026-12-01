import { NextResponse } from "next/server";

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
 * Resolves the canonical origin of the request.
 * Always prefers NEXT_PUBLIC_SITE_URL if configured.
 * Strictly gates X-Forwarded-Host to trusted platforms (Vercel) to prevent host header poisoning.
 * Outside trusted platforms, strictly returns new URL(request.url).origin.
 */
export function getCanonicalOrigin(request: Request): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    try {
      const siteUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL);
      return siteUrl.origin;
    } catch {
      // Fall through to request origin if invalid URL
    }
  }

  const isVercel = Boolean(process.env.VERCEL) || process.env.VERCEL === "1";

  if (isVercel) {
    const forwardedHost = request.headers.get("x-forwarded-host");
    const rawProto = request.headers.get("x-forwarded-proto") || "https";
    const forwardedProto =
      rawProto === "http" || rawProto === "https" ? rawProto : "https";

    if (forwardedHost) {
      const host = forwardedHost.split(",")[0].trim();
      if (/^[a-zA-Z0-9.\-:]+$/.test(host)) {
        return `${forwardedProto}://${host}`;
      }
    }
  }

  try {
    const requestUrl = new URL(request.url);
    return requestUrl.origin;
  } catch {
    return "http://localhost:3000";
  }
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

/**
 * Strict fail-closed CSRF validation for state-changing route handlers.
 * Enforces:
 * 1. Sec-Fetch-Site is not 'cross-site'
 * 2. Origin header is present and non-empty
 * 3. Origin matches request.url origin (or NEXT_PUBLIC_SITE_URL fallback behind proxies)
 * Returns a 403 NextResponse if invalid, or null if valid.
 */
export function verifyCsrfOrigin(request: Request): NextResponse | null {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const requestUrl = new URL(request.url);
  if (isSameOrigin(origin, requestUrl.origin)) {
    return null;
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl && isSameOrigin(origin, siteUrl)) {
    return null;
  }

  return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
}

export { getSafeAuthErrorMessage } from "./error-messages";

