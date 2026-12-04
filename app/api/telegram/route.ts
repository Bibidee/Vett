import { after, NextResponse } from "next/server";
import { Bot } from "grammy";
import { newCheckId, runCheck } from "@/lib/check";
import { env } from "@/lib/env";
import { isQuoteToken } from "@/lib/evidence";
import { parseInput } from "@/lib/input";
import { TG_LIMIT, limited } from "@/lib/ratelimit";
import { deps, store } from "@/lib/services";
import { LIMIT_MSG, USAGE, parseCommand, renderCard, secretOk } from "@/lib/telegram";
import { publicCheck } from "@/lib/view";

export const maxDuration = 60;

type Update = { message?: { message_id: number; chat: { id: number; type: string }; text?: string; reply_to_message?: { text?: string; caption?: string } } };

export async function POST(req: Request) {
  if (!secretOk(req.headers.get("x-telegram-bot-api-secret-token"), env.tgSecret)) return new NextResponse("unauthorized", { status: 401 });
  const upd = (await req.json().catch(() => null)) as Update | null;
  const m = upd?.message;
  if (!m?.text || !/^\/check(@\w+)?(\s|$)/i.test(m.text)) return NextResponse.json({ ok: true });
  const bot = new Bot(env.tgToken);
  const chat = m.chat.id;
  after(async () => {
    const say = (t: string) => bot.api.sendMessage(chat, t, { link_preview_options: { is_disabled: true } });
    try {
      const cmd = parseCommand(m);
      if (!cmd) return void (await say(USAGE));
      const p = parseInput({ text: cmd.text, tokenAddress: cmd.token, confirmToken: Boolean(cmd.token), source: "telegram" });
      if (!p.ok && p.error === "AMBIGUOUS_TOKEN") return void (await say(`This promotion names more than one address. Reply /check <address> with the token you mean:\n${p.candidates.join("\n")}\nData by Coingecko API`));
      if (!p.ok || isQuoteToken(p.token)) return void (await say(p.ok ? "SOL and stablecoins can't be checked.\nData by Coingecko API" : USAGE));
      if (await limited(store(), `chat:${chat}`, TG_LIMIT)) return void (await say(LIMIT_MSG));
      const wait = await say("Checking…\nData by Coingecko API");
      const id = newCheckId();
      await store().createCheck({ id, source: "telegram", inputText: p.text, tokenAddress: p.token, rulesVersion: env.rulesVersion });
      await runCheck(id, deps());
      const c = await store().getCheck(id);
      const view = c ? publicCheck(c, await store().getReceipt(id), env.network) : null;
      const out = view && view.claims.length ? renderCard(view, env.baseUrl) : `The check could not be completed${view?.errorCode ? ` (${view.errorCode})` : ""}.\n${env.baseUrl}/c/${id}\nData by Coingecko API`;
      await bot.api.editMessageText(chat, wait.message_id, out, { link_preview_options: { is_disabled: true } });
    } catch {
      await say(`Something went wrong. Please try again.\nData by Coingecko API`).catch(() => {});
    }
  });
  return NextResponse.json({ ok: true });
}
