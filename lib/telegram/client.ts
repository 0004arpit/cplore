import "server-only";

export interface TelegramSendResult {
  ok: boolean;
  messageId?: number;
  blocked?: boolean; // true if user blocked bot (HTTP 403)
  description?: string;
  statusCode?: number;
}

export interface TelegramSendOptions {
  botToken?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

/** A hung Telegram call must not stall the sequential alert loop in the tick. */
export const TELEGRAM_TIMEOUT_MS = 10_000;

/**
 * Sends a plain text message via Telegram Bot API.
 * Rules:
 * - Outbound calls ONLY hit https://api.telegram.org (SSRF guard).
 * - Plain text only (no parse_mode, disable_web_page_preview: true).
 * - Distinguishes HTTP 403 (user blocked bot) cleanly.
 * - Never logs bot tokens.
 */
export async function sendTelegramMessage(
  chatId: number,
  text: string,
  options?: TelegramSendOptions
): Promise<TelegramSendResult> {
  const token = options?.botToken || process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return {
      ok: false,
      blocked: false,
      description: "TELEGRAM_BOT_TOKEN is not configured",
      statusCode: 500,
    };
  }

  // SSRF guard: strictly hit api.telegram.org
  const targetHost = "api.telegram.org";
  const url = `https://${targetHost}/bot${token}/sendMessage`;

  const fetcher = options?.fetchFn || fetch;

  try {
    const res = await fetcher(url, {
      method: "POST",
      signal: AbortSignal.timeout(options?.timeoutMs ?? TELEGRAM_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json().catch(() => null);

    if (res.ok && data?.ok) {
      return {
        ok: true,
        messageId: data.result?.message_id,
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        blocked: true,
        statusCode: 403,
        description: data?.description || "Bot was blocked by the user",
      };
    }

    return {
      ok: false,
      blocked: false,
      statusCode: res.status,
      description:
        data?.description || `Telegram API returned HTTP ${res.status}`,
    };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      blocked: false,
      statusCode: 500,
      description: `Telegram request failed: ${errMsg}`,
    };
  }
}
