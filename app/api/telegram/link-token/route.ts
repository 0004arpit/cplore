import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import {
  generateLinkToken,
  hashLinkToken,
  buildTelegramDeepLink,
} from "@/lib/telegram/tokens";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function POST(request: Request) {
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  const botUsername = process.env.TELEGRAM_BOT_USERNAME;
  if (!botUsername) {
    return NextResponse.json(
      { error: "Telegram bot is not configured" },
      { status: 503 }
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:link-token`, 10, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const token = generateLinkToken();
    const tokenHash = hashLinkToken(token);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const admin = getAdminClient();

    // Delete any existing unused token for this user
    await admin
      .from("telegram_link_tokens")
      .delete()
      .eq("user_id", user.id);

    const { error } = await admin.from("telegram_link_tokens").insert({
      token_hash: tokenHash,
      user_id: user.id,
      expires_at: expiresAt,
    });

    if (error) {
      console.error("Insert telegram_link_token error:", error);
      return internalErrorResponse();
    }

    const deepLink = buildTelegramDeepLink(botUsername, token);

    return NextResponse.json({
      deepLink,
      expiresAt,
    });
  } catch (err) {
    console.error("Telegram link-token error:", err);
    return internalErrorResponse();
  }
}
