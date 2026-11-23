import { describe, it, expect } from "vitest";
import {
  generateLinkToken,
  hashLinkToken,
  isTokenExpired,
  buildTelegramDeepLink,
} from "../lib/telegram/tokens";
import { parseTelegramCommand } from "../lib/telegram/commands";

describe("generateLinkToken & hashLinkToken", () => {
  it("generates a 32-character base64url random token", () => {
    const token = generateLinkToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });

  it("produces distinct tokens across multiple invocations", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateLinkToken()));
    expect(tokens.size).toBe(50);
  });

  it("computes deterministic 64-char SHA-256 hex digest", () => {
    const token = "sample_test_token_1234567890";
    const hash1 = hashLinkToken(token);
    const hash2 = hashLinkToken(token);
    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[a-f0-9]{64}$/);

    const hashDiff = hashLinkToken("different_token");
    expect(hash1).not.toBe(hashDiff);
  });
});

describe("isTokenExpired", () => {
  const now = 1700000000000;

  it("returns false when token expiration is in the future", () => {
    const expiresAt = new Date(now + 15 * 60 * 1000).toISOString();
    expect(isTokenExpired(expiresAt, now)).toBe(false);
  });

  it("returns true when token expiration has passed", () => {
    const expiresAt = new Date(now - 1000).toISOString();
    expect(isTokenExpired(expiresAt, now)).toBe(true);
  });

  it("returns true at exact expiration timestamp", () => {
    const expiresAt = new Date(now).toISOString();
    expect(isTokenExpired(expiresAt, now)).toBe(true);
  });

  it("returns true for invalid timestamp", () => {
    expect(isTokenExpired("invalid-date", now)).toBe(true);
  });
});

describe("buildTelegramDeepLink", () => {
  it("builds correct deep link URL", () => {
    expect(buildTelegramDeepLink("cplore_bot", "tok123")).toBe(
      "https://t.me/cplore_bot?start=tok123"
    );
  });

  it("strips leading @ from bot username if present", () => {
    expect(buildTelegramDeepLink("@cplore_bot", "tok123")).toBe(
      "https://t.me/cplore_bot?start=tok123"
    );
  });
});

describe("parseTelegramCommand", () => {
  it("parses /start with token", () => {
    expect(parseTelegramCommand("/start abc123xyz")).toEqual({
      type: "start",
      token: "abc123xyz",
    });
  });

  it("parses /start without token", () => {
    expect(parseTelegramCommand("/start")).toEqual({
      type: "start_no_token",
    });
    expect(parseTelegramCommand("/start   ")).toEqual({
      type: "start_no_token",
    });
  });

  it("parses /start@BotName with token", () => {
    expect(parseTelegramCommand("/start@CpLoreBot abc123xyz")).toEqual({
      type: "start",
      token: "abc123xyz",
    });
    expect(parseTelegramCommand("/start@CpLoreBot")).toEqual({
      type: "start_no_token",
    });
  });

  it("parses /stop", () => {
    expect(parseTelegramCommand("/stop")).toEqual({ type: "stop" });
    expect(parseTelegramCommand("/stop@CpLoreBot")).toEqual({ type: "stop" });
  });

  it("falls back to help for other commands or messages", () => {
    expect(parseTelegramCommand("/help")).toEqual({ type: "help" });
    expect(parseTelegramCommand("hello")).toEqual({ type: "help" });
    expect(parseTelegramCommand("")).toEqual({ type: "help" });
    expect(parseTelegramCommand(null)).toEqual({ type: "help" });
    expect(parseTelegramCommand(undefined)).toEqual({ type: "help" });
  });
});
