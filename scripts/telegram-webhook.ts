/**
 * Registers Telegram Webhook with secret token.
 * Usage: npm run telegram:webhook [baseUrl]
 */
async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (!token) {
    console.error("Error: TELEGRAM_BOT_TOKEN environment variable is missing.");
    process.exit(1);
  }
  if (!secret) {
    console.error(
      "Error: TELEGRAM_WEBHOOK_SECRET environment variable is missing."
    );
    process.exit(1);
  }

  const siteUrl =
    process.argv[2] ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://cplore.vercel.app";
  const webhookUrl = `${siteUrl.replace(/\/$/, "")}/api/telegram`;

  console.log(`Setting Telegram webhook for URL: ${webhookUrl}`);

  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secret,
      allowed_updates: ["message"],
    }),
  });

  const data = await res.json().catch(() => null);
  if (res.ok && data?.ok) {
    console.log("Telegram webhook successfully registered!");
    console.log(`Description: ${data.description || "Webhook was set"}`);
  } else {
    console.error(
      "Failed to set webhook. Telegram response:",
      data?.description || res.status
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Webhook registration failed:", err);
  process.exit(1);
});
