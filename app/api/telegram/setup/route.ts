import { NextResponse } from "next/server";
import { Bot } from "grammy";
import { env } from "@/lib/env";
import { isAdmin } from "@/lib/security";

/**
 * Operator-only (x-vett-admin header): shows how the Telegram webhook is configured and applies the two settings the
 * menu needs. The bot token and webhook secret stay on the server; the response contains neither.
 *   GET  -> webhook status (host and path of the URL, pending updates, last error, allowed_updates) and the command list
 *   POST -> sets the command list (/start, /check) and makes sure the webhook delivers `message` and `callback_query`
 *           updates, keeping the existing webhook URL.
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
    if (before.webhook.configured && allowed.length > 0 && NEEDED.some((u) => !allowed.includes(u))) {
      const info = await bot.api.getWebhookInfo();
      await bot.api.setWebhook(info.url ?? "", { secret_token: env.tgSecret, allowed_updates: [...new Set([...allowed, ...NEEDED])] as never });
      changes.push(`webhook allowed_updates extended to include ${NEEDED.filter((u) => !allowed.includes(u)).join(", ")}`);
    } else if (!before.webhook.configured) changes.push("no webhook is configured: nothing changed there");
    else changes.push("webhook already delivers message and callback_query updates");
    return NextResponse.json({ changes, after: await status(bot) });
  } catch (e) {
    return NextResponse.json({ error: "TELEGRAM_API_ERROR", detail: e instanceof Error ? e.message.replace(/bot\d+:[\w-]+/g, "bot<redacted>") : "unknown" }, { status: 502 });
  }
}
