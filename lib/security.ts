import crypto from "crypto";
import { NextResponse } from "next/server";

/**
 * Standard generic 500 internal error response.
 * Prevents leakage of internal stack traces, database schema details, or error messages.
 */
export function internalErrorResponse() {
  return NextResponse.json(
    { error: "internal_error", message: "An unexpected error occurred." },
    { status: 500 }
  );
}

/**
 * Standard 429 rate limit exceeded response.
 */
export function rateLimitResponse(resetSeconds?: number) {
  return NextResponse.json(
    { error: "rate_limit_exceeded", message: "Too many requests. Please try again later." },
    {
      status: 429,
      headers: resetSeconds ? { "Retry-After": String(resetSeconds) } : undefined,
    }
  );
}

/**
 * Pure timing-safe bearer token verification.
 * Returns true if headerValue is "Bearer <secret>" matching expectedSecret.
 */
export function verifyBearer(headerValue: string | null | undefined, expectedSecret: string): boolean {
  if (!headerValue || !expectedSecret) return false;
  const parts = headerValue.trim().split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") return false;
  const token = parts[1];

  const tokenBuf = Buffer.from(token, "utf-8");
  const secretBuf = Buffer.from(expectedSecret, "utf-8");

  if (tokenBuf.length !== secretBuf.length) {
    // Avoid timing leakage on length mismatch by comparing tokenBuf to itself
    crypto.timingSafeEqual(tokenBuf, tokenBuf);
    return false;
  }

  return crypto.timingSafeEqual(tokenBuf, secretBuf);
}

