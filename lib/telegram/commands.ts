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
