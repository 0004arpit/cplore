import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { verifyTelegramWebhookSecret } from "../lib/telegram/webhook-auth";
import { sendTelegramMessage } from "../lib/telegram/client";

describe("verifyTelegramWebhookSecret (Timing-Safe Authentication)", () => {
  const secret = "correct_webhook_secret_key_123456789";

  it("returns true for matching secret", () => {
    expect(verifyTelegramWebhookSecret(secret, secret)).toBe(true);
  });

  it("returns false for mismatched secret of same length", () => {
    const wrong = "correct_webhook_secret_key_123456780";
    expect(verifyTelegramWebhookSecret(wrong, secret)).toBe(false);
  });

  it("returns false for mismatched length while calling timingSafeEqual to avoid length-oracle", () => {
    const crypto = require("crypto");
    const spy = vi.spyOn(crypto, "timingSafeEqual");
    expect(verifyTelegramWebhookSecret("short", secret)).toBe(false);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("returns false for null, undefined, or empty values", () => {
    expect(verifyTelegramWebhookSecret(null, secret)).toBe(false);
    expect(verifyTelegramWebhookSecret(undefined, secret)).toBe(false);
    expect(verifyTelegramWebhookSecret("", secret)).toBe(false);
    expect(verifyTelegramWebhookSecret(secret, null)).toBe(false);
    expect(verifyTelegramWebhookSecret(secret, "")).toBe(false);
  });
});

describe("sendTelegramMessage", () => {
  it("successfully sends message and returns messageId", async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 12345 } }),
    });

    const res = await sendTelegramMessage(999999, "Hello world", {
      botToken: "test_token",
      fetchFn: fakeFetch as unknown as typeof fetch,
    });

    expect(res.ok).toBe(true);
    expect(res.messageId).toBe(12345);

    expect(fakeFetch).toHaveBeenCalledWith(
      "https://api.telegram.org/bottest_token/sendMessage",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: 999999,
          text: "Hello world",
          disable_web_page_preview: true,
        }),
      })
    );
  });

  it("distinguishes HTTP 403 user blocked error cleanly", async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        ok: false,
        error_code: 403,
        description: "Forbidden: bot was blocked by the user",
      }),
    });

    const res = await sendTelegramMessage(999999, "Hello world", {
      botToken: "test_token",
      fetchFn: fakeFetch as unknown as typeof fetch,
    });

    expect(res.ok).toBe(false);
    expect(res.blocked).toBe(true);
    expect(res.statusCode).toBe(403);
    expect(res.description).toContain("blocked");
  });

  it("handles transient HTTP 500 error", async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({
        ok: false,
        error_code: 500,
        description: "Internal Server Error",
      }),
    });

    const res = await sendTelegramMessage(999999, "Hello world", {
      botToken: "test_token",
      fetchFn: fakeFetch as unknown as typeof fetch,
    });

    expect(res.ok).toBe(false);
    expect(res.blocked).toBe(false);
    expect(res.statusCode).toBe(500);
  });

  it("returns error when TELEGRAM_BOT_TOKEN is missing", async () => {
    const originalToken = process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;

    const res = await sendTelegramMessage(999999, "Hello world", {
      botToken: undefined,
    });

    expect(res.ok).toBe(false);
    expect(res.description).toContain("TELEGRAM_BOT_TOKEN is not configured");

    if (originalToken) {
      process.env.TELEGRAM_BOT_TOKEN = originalToken;
    }
  });
});
