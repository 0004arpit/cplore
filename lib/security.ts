import crypto from "crypto";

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

