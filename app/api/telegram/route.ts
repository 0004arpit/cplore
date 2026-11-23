import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminClient } from "@/lib/supabase/admin";
import { parseTelegramCommand } from "@/lib/telegram/commands";
import { hashLinkToken, isTokenExpired } from "@/lib/telegram/tokens";
import { sendTelegramMessage } from "@/lib/telegram/client";
import { verifyTelegramWebhookSecret } from "@/lib/telegram/webhook-auth";

const telegramUpdateSchema = z.object({
  update_id: z.number(),
  message: z
    .object({
      message_id: z.number(),
      from: z
        .object({
          id: z.number(),
          first_name: z.string().optional(),
          username: z.string().optional(),
        })
        .optional(),
      chat: z.object({
        id: z.number(),
        type: z.string(),
      }),
      text: z.string().optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const secretHeader = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (!verifyTelegramWebhookSecret(secretHeader, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = telegramUpdateSchema.safeParse(body);
  if (!parsed.success || !parsed.data.message?.text) {
    return NextResponse.json({ ok: true });
  }

  const { chat, text } = parsed.data.message;
  const chatId = chat.id;
  const cmd = parseTelegramCommand(text);
  const admin = getAdminClient();

  if (cmd.type === "start") {
    const tokenHash = hashLinkToken(cmd.token);
    const { data: tokenRow } = await admin
      .from("telegram_link_tokens")
      .select("user_id, expires_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (!tokenRow || isTokenExpired(tokenRow.expires_at, Date.now())) {
      if (tokenRow) {
        await admin
          .from("telegram_link_tokens")
          .delete()
          .eq("token_hash", tokenHash);
      }
      await sendTelegramMessage(
        chatId,
        "This connection link has expired or is invalid. Please generate a new connection link in CpLore Settings: https://cplore.vercel.app/settings"
      );
      return NextResponse.json({ ok: true });
    }

    // Valid token: move chat_id if already linked to another account
    await admin.from("telegram_links").delete().eq("chat_id", chatId);
    await admin.from("telegram_links").upsert(
      {
        user_id: tokenRow.user_id,
        chat_id: chatId,
        linked_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    // Automatically enable alerts on initial link
    await admin
      .from("profiles")
      .update({ alerts_enabled: true })
      .eq("id", tokenRow.user_id);

    // Delete used token
    await admin
      .from("telegram_link_tokens")
      .delete()
      .eq("token_hash", tokenHash);

    await sendTelegramMessage(
      chatId,
      "Linked! Your CpLore contest alerts are now connected.\n\nYou will receive a morning digest and ~1-hour reminders before rounds. Manage your alert settings anytime at:\nhttps://cplore.vercel.app/settings"
    );

    return NextResponse.json({ ok: true });
  }

  if (cmd.type === "start_no_token") {
    await sendTelegramMessage(
      chatId,
      "Welcome to CpLore Alerts Bot!\n\nTo link your account, visit CpLore Settings and click 'Connect Telegram':\nhttps://cplore.vercel.app/settings"
    );
    return NextResponse.json({ ok: true });
  }

  if (cmd.type === "stop") {
    const { data: linkRow } = await admin
      .from("telegram_links")
      .select("user_id")
      .eq("chat_id", chatId)
      .maybeSingle();

    if (linkRow) {
      await admin
        .from("profiles")
        .update({ alerts_enabled: false })
        .eq("id", linkRow.user_id);

      await sendTelegramMessage(
        chatId,
        "Alerts turned off. You can re-enable them anytime in CpLore Settings:\nhttps://cplore.vercel.app/settings"
      );
    } else {
      await sendTelegramMessage(
        chatId,
        "No linked CpLore account found for this chat."
      );
    }

    return NextResponse.json({ ok: true });
  }

  // Help fallback for any other message
  await sendTelegramMessage(
    chatId,
    "CpLore Alerts Bot\n\nCommands:\n/start - Connect your account (via link from settings)\n/stop - Turn off all contest notifications\n\nConfigure your alert schedule and divisions at:\nhttps://cplore.vercel.app/settings"
  );

  return NextResponse.json({ ok: true });
}
