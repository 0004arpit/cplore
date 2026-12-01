import crypto from "crypto";

/**
 * Pure function to verify Telegram webhook secret header using timing-safe comparison.
 * Avoids timing attack vulnerabilities.
 */
export function verifyTelegramWebhookSecret(
  headerSecret: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  if (!headerSecret || !expectedSecret) return false;
  const headerBuf = Buffer.from(headerSecret);
  const expectedBuf = Buffer.from(expectedSecret);

  if (headerBuf.length !== expectedBuf.length) {
    crypto.timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }

  return crypto.timingSafeEqual(headerBuf, expectedBuf);
}
