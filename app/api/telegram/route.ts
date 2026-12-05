import { after, NextResponse } from "next/server";
import { Bot } from "grammy";
import { z } from "zod";
import { newCheckId, runCheck } from "@/lib/check";
import { env } from "@/lib/env";
import { isQuoteToken } from "@/lib/evidence";
import { parseAndResolve, resolveAddresses } from "@/lib/resolve";
import { caseFacts, caseLines } from "@/lib/casefile";
import { UnsupportedToken } from "@/lib/evidence";
import { TG_LIMIT, limited } from "@/lib/ratelimit";
import { overBudget, readJson, secretEq } from "@/lib/security";
import { deps, store } from "@/lib/services";
import { LIMIT_MSG, USAGE, parseCommand, renderCard, renderCaseFile } from "@/lib/telegram";
import { handleUi, isCheckCommand } from "@/lib/tgbot";
import { publicCheck } from "@/lib/view";

export const maxDuration = 60;

/** Only the fields Vett reads; anything else in the update is ignored. */
const UpdateSchema = z.object({
  update_id: z.number().int().nonnegative(),
  message: z.object({
    message_id: z.number().int(),
    chat: z.object({ id: z.number().int(), type: z.string() }),
    text: z.string().max(4096).optional(),
    reply_to_message: z.object({ message_id: z.number().int(), text: z.string().max(4096).optional(), caption: z.string().max(4096).optional() }).optional(),
  }).optional(),
  /** Presses of the inline menu buttons. `message` is absent for inline-mode messages, which Vett does not send. */
  callback_query: z.object({
    id: z.string().max(128),
    data: z.string().max(64).optional(),
    message: z.object({ message_id: z.number().int(), chat: z.object({ id: z.number().int(), type: z.string() }) }).optional(),
  }).optional(),
}).passthrough();

/** Menu UI throttle per chat (hourly): generous for people, a ceiling for floods. /check has its own limit below. */
const UI_LIMIT = 60;

export async function POST(req: Request) {
  if (!secretEq(req.headers.get("x-telegram-bot-api-secret-token"), env.tgSecret)) return new NextResponse("unauthorized", { status: 401 });
  const body = await readJson(req, 65_536);
  const parsed = body.ok ? UpdateSchema.safeParse(body.body) : null;
  if (!parsed?.success) return NextResponse.json({ ok: true }); // malformed: acknowledge, do nothing
  const upd = parsed.data;
  // Telegram retries webhooks; each update_id is processed once (A-19).
  if (!(await store().firstSeen(upd.update_id))) return NextResponse.json({ ok: true, duplicate: true });
  const m = upd.message;
  // Everything except /check (the /start menu, button presses, nudges in private chats) is the UI layer. /check is unchanged below.
  if (!upd.callback_query && !m) return NextResponse.json({ ok: true }); // other update types (edits, channel posts…) are ignored
  if (upd.callback_query || !isCheckCommand(m?.text)) {
    after(async () => {
      try {
        const api = new Bot(env.tgToken).api;
        await handleUi(upd, {
          api: {
            sendMessage: (c, t, o) => api.sendMessage(c, t, o as never),
            editMessageText: (c, i, t, o) => api.editMessageText(c, i, t, o as never),
            answerCallbackQuery: (id, o) => api.answerCallbackQuery(id, o),
          },
          site: env.baseUrl || "https://the-vett.vercel.app",
          allow: async (chatId) => !(await limited(store(), `tgui:${chatId}`, UI_LIMIT)),
        });
      } catch (e) { console.error(JSON.stringify({ stage: "telegram-ui", level: "error", err: e instanceof Error ? e.message : "unknown" })); }
    });
    return NextResponse.json({ ok: true });
  }
  if (!m?.text) return NextResponse.json({ ok: true });

  const bot = new Bot(env.tgToken);
  const chat = m.chat.id;
  // Reply under the promotion itself when /check was a reply to it; otherwise under the command.
  const replyTo = m.reply_to_message?.message_id ?? m.message_id;
  const opts = { link_preview_options: { is_disabled: true }, reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } };
  after(async () => {
    const say = (t: string) => bot.api.sendMessage(chat, t, opts);
    try {
      const cmd = parseCommand(m);
      if (!cmd) return void (await say(USAGE));
      if (cmd.addressOnly) {
        // /check <address or link> with no promotion text: the token's case file (the common promises tested against the data).
        const r = await resolveAddresses(cmd.addresses ?? []);
        if (!r.ok) return void (await say(r.error === "AMBIGUOUS_TOKEN" ? `That names more than one token. Send /check <address> with the one you mean:\n${r.candidates.join("\n")}\nOn-chain data powered by Coingecko API` : "That address is neither a token nor a pool Coingecko knows. Send /check <token address>.\nOn-chain data powered by Coingecko API"));
        if (isQuoteToken(r.token)) return void (await say("SOL and stablecoins can't be checked.\nOn-chain data powered by Coingecko API"));
        if (await limited(store(), `chat:${chat}`, TG_LIMIT)) return void (await say(LIMIT_MSG));
        if (await overBudget(store(), "scans")) return void (await say("Vett has reached today's budget. Please try again tomorrow.\nOn-chain data powered by Coingecko API"));
        const wait = await say("Opening the token's case file…\nOn-chain data powered by Coingecko API");
        try {
          const { evidence } = await deps().collect(r.token);
          await bot.api.editMessageText(chat, wait.message_id, renderCaseFile(r.token, caseFacts(evidence), caseLines(evidence), env.rulesVersion, env.baseUrl || "https://the-vett.vercel.app"), { link_preview_options: { is_disabled: true } });
        } catch (e) {
          await bot.api.editMessageText(chat, wait.message_id, e instanceof UnsupportedToken ? "That token is the quote side of its main pool, so it can't be checked.\nOn-chain data powered by Coingecko API" : `The case file could not be read right now. Try again shortly, or open it on the web: ${env.baseUrl || "https://the-vett.vercel.app"}/t/${r.token}`, { link_preview_options: { is_disabled: true } });
        }
        return;
      }
      const p = await parseAndResolve({ text: cmd.text, tokenAddress: cmd.token, confirmToken: Boolean(cmd.token), visibility: "unlisted", source: "telegram" });
      if (!p.ok && p.error === "NOT_A_TOKEN") return void (await say("That address is neither a token nor a pool Coingecko knows. Reply /check <token address>.\nOn-chain data powered by Coingecko API"));
      if (!p.ok && p.error === "AMBIGUOUS_TOKEN") return void (await say(`This promotion names more than one token. Reply /check <address> with the token you mean:\n${p.candidates.join("\n")}\nOn-chain data powered by Coingecko API`));
      if (!p.ok || isQuoteToken(p.token)) return void (await say(p.ok ? "SOL and stablecoins can't be checked.\nOn-chain data powered by Coingecko API" : USAGE));
      if (await limited(store(), `chat:${chat}`, TG_LIMIT)) return void (await say(LIMIT_MSG));
      if (await overBudget(store(), "checks")) return void (await say("Vett has reached today's check budget. Please try again tomorrow.\nOn-chain data powered by Coingecko API"));
      const wait = await say("Checking the claims…\nOn-chain data powered by Coingecko API");
      const id = newCheckId();
      // Telegram messages are unlisted: never shown in the public feed, Ledger or exports (privacy, §8).
      await store().createCheck(id, { text: p.text, token: p.token, source: "telegram", sourceKind: "user_telegram", visibility: "unlisted", platform: "telegram" }, env.rulesVersion);
      await runCheck(id, deps());
      const c = await store().getCheck(id);
      const view = c ? publicCheck(c, await store().getReceipt(id), env.network) : null;
      const out = view && view.claims.length ? renderCard(view, env.baseUrl) : `The check could not be completed${view?.errorCode ? ` (${view.errorCode})` : ""}.\n${env.baseUrl}/c/${id}\nOn-chain data powered by Coingecko API`;
      await bot.api.editMessageText(chat, wait.message_id, out, { link_preview_options: { is_disabled: true } });
    } catch {
      await say("Something went wrong. Please try again.\nOn-chain data powered by Coingecko API").catch(() => {});
    }
  });
  return NextResponse.json({ ok: true });
}
