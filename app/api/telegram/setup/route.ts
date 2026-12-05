import { NextResponse } from "next/server";
import { Bot } from "grammy";
import { env } from "@/lib/env";
import { isAdmin } from "@/lib/security";

/**
 * Operator-only (x-vett-admin header): shows how the Telegram webhook is configured and applies the two settings the
 * menu needs. The bot token and webhook secret stay on the server; the response contains neither.
 *   GET  -> webhook status (host and path of the URL, pending updates, last error, allowed_updates) and the command list
 *   POST -> sets the command list (/start, /check), points the webhook at PUBLIC_BASE_URL/api/telegram and makes sure it
 *           delivers `message` and `callback_query` updates (same secret_token).
 * Telegram: when setWebhook omits allowed_updates the previous setting is kept, so it is always passed explicitly.
 */
const COMMANDS = [
  { command: "start", description: "Show the Vett menu" },
  { command: "check", description: "Check the claims in a token promotion" },
];
const NEEDED = ["message", "callback_query"];

async function status(bot: Bot) {
  const [info, commands] = await Promise.all([bot.api.getWebhookInfo(), bot.api.getMyCommands()]);
  let target: string | null = null;
  try { if (info.url) { const u = new URL(info.url); target = `${u.origin}${u.pathname}`; } } catch { /* no webhook */ }
  return {
    webhook: {
      configured: Boolean(info.url), target, pendingUpdates: info.pending_update_count, maxConnections: info.max_connections ?? null,
      allowedUpdates: (info.allowed_updates ?? []) as string[], // empty or absent = Telegram's default set, which includes callback_query
      lastErrorAt: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null, lastError: info.last_error_message ?? null,
    },
    commands,
  };
}

export async function GET(req: Request) {
  if (!isAdmin(req) || !env.tgToken) return new NextResponse("not found", { status: 404 });
  try { return NextResponse.json(await status(new Bot(env.tgToken))); }
  catch (e) { return NextResponse.json({ error: "TELEGRAM_API_ERROR", detail: e instanceof Error ? e.message.replace(/bot\d+:[\w-]+/g, "bot<redacted>") : "unknown" }, { status: 502 }); }
}

export async function POST(req: Request) {
  if (!isAdmin(req) || !env.tgToken || !env.tgSecret) return new NextResponse("not found", { status: 404 });
  const bot = new Bot(env.tgToken);
  try {
    const before = await status(bot);
    const changes: string[] = [];
    await bot.api.setMyCommands(COMMANDS);
    changes.push("commands set: /start, /check");
    const allowed = before.webhook.allowedUpdates;
    const info = await bot.api.getWebhookInfo();
    // The webhook must live on the production site (PUBLIC_BASE_URL), not on an old alias.
    const desired = env.baseUrl.startsWith("https://") ? `${env.baseUrl}/api/telegram` : null;
    const needsUpdates = allowed.length > 0 && NEEDED.some((u) => !allowed.includes(u));
    const needsMove = Boolean(desired) && before.webhook.configured && info.url !== desired;
    if (!before.webhook.configured) changes.push("no webhook is configured: nothing changed there");
    else if (needsUpdates || needsMove) {
      // Omitting allowed_updates keeps the previous setting (Telegram's default set when it was empty), so it is only passed when it changes.
      const nextAllowed = needsUpdates ? [...new Set([...allowed, ...NEEDED])] : undefined;
      await bot.api.setWebhook(needsMove ? (desired as string) : (info.url ?? ""), { secret_token: env.tgSecret, ...(nextAllowed ? { allowed_updates: nextAllowed as never } : {}) });
      if (needsMove) changes.push(`webhook moved to ${desired}`);
      if (needsUpdates) changes.push(`webhook allowed_updates extended to include ${NEEDED.filter((u) => !allowed.includes(u)).join(", ")}`);
    } else changes.push("webhook already on the production URL and delivering message and callback_query updates");
    return NextResponse.json({ changes, after: await status(bot) });
  } catch (e) {
    return NextResponse.json({ error: "TELEGRAM_API_ERROR", detail: e instanceof Error ? e.message.replace(/bot\d+:[\w-]+/g, "bot<redacted>") : "unknown" }, { status: 502 });
  }
}
