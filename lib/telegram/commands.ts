export type ParsedTelegramCommand =
  | { type: "start"; token: string }
  | { type: "start_no_token" }
  | { type: "stop" }
  | { type: "help" };

/**
 * Parses Telegram command text:
 * - /start <token> -> links account
 * - /start -> prompts user to link via site
 * - /stop -> turns alerts off
 * - other -> short help message
 */
export function parseTelegramCommand(
  text: string | null | undefined
): ParsedTelegramCommand {
  if (!text || typeof text !== "string") {
    return { type: "help" };
  }

  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) {
    return { type: "help" };
  }

  // Handle command and optional bot suffix (e.g. /start@CpLoreBot)
  const parts = trimmed.split(/\s+/);
  const rawCommand = parts[0].toLowerCase();
  const command = rawCommand.split("@")[0]; // "/start@cplorebot" -> "/start"

  if (command === "/start") {
    const token = parts[1]?.trim();
    if (token) {
      return { type: "start", token };
    }
    return { type: "start_no_token" };
  }

  if (command === "/stop") {
    return { type: "stop" };
  }

  return { type: "help" };
}

/**
 * Account-changing commands only work in a private chat with the bot. In a group,
 * every member would receive the linked user's alerts and any member could /stop them.
 */
export function isAllowedInChat(cmd: ParsedTelegramCommand, chatType: string): boolean {
  if (cmd.type === "start" || cmd.type === "stop") {
    return chatType === "private";
  }
  return true;
}

export const PRIVATE_CHAT_ONLY_START_MESSAGE =
  "For your privacy, CpLore can only be linked in a private chat with this bot. This link was posted in a group, so it has been cancelled. Please create a new link in CpLore Settings and open it in a private chat: https://cplore.vercel.app/settings";

export const PRIVATE_CHAT_ONLY_STOP_MESSAGE =
  "Alerts can only be turned off from a private chat with this bot, or in CpLore Settings: https://cplore.vercel.app/settings";
