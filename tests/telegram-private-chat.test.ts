import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const ops: string[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "upsert", "delete"]) {
        b[m] = () => {
          ops.push(`${table}.${m}`);
          return b;
        };
      }
      b.eq = () => b;
      b.maybeSingle = async () => ({ data: null, error: null });
      b.then = (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null });
      return b;
    },
  }),
}));

const sent: string[] = [];
vi.mock("@/lib/telegram/client", () => ({
  sendTelegramMessage: vi.fn(async (_c: number, text: string) => {
    sent.push(text);
    return { ok: true };
  }),
}));

import { isAllowedInChat, parseTelegramCommand, PRIVATE_CHAT_ONLY_START_MESSAGE, PRIVATE_CHAT_ONLY_STOP_MESSAGE } from "../lib/telegram/commands";
import { POST as webhook } from "../app/api/telegram/route";

const SECRET = "t".repeat(32);
const update = (text: string, type: string) =>
  new Request("http://localhost:3000/api/telegram", {
    method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": SECRET, "content-type": "application/json" },
    body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: -100, type }, text } }),
  });

describe("/start and /stop only in private chats", () => {
  beforeEach(() => {
    ops.length = 0;
    sent.length = 0;
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
  });

  it("pure rule", () => {
    expect(isAllowedInChat(parseTelegramCommand("/start abc"), "private")).toBe(true);
    expect(isAllowedInChat(parseTelegramCommand("/start abc"), "group")).toBe(false);
    expect(isAllowedInChat(parseTelegramCommand("/stop"), "supergroup")).toBe(false);
    expect(isAllowedInChat(parseTelegramCommand("/stop@CpLoreBot"), "channel")).toBe(false);
    expect(isAllowedInChat(parseTelegramCommand("/help"), "group")).toBe(true);
  });

  it("/start <token> in a group cancels the token and never links the group", async () => {
    await webhook(update("/start sometoken", "group"));
    expect(ops).toEqual(["telegram_link_tokens.delete"]);
    expect(sent).toEqual([PRIVATE_CHAT_ONLY_START_MESSAGE]);
  });

  it("/stop in a supergroup changes nothing", async () => {
    await webhook(update("/stop", "supergroup"));
    expect(ops).toEqual([]);
    expect(sent).toEqual([PRIVATE_CHAT_ONLY_STOP_MESSAGE]);
  });

  it("/stop in a private chat still works as before", async () => {
    await webhook(update("/stop", "private"));
    expect(ops).toContain("telegram_links.select");
  });
});
