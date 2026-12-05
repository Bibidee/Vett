import { TELEGRAM_BOT } from "./present";

/**
 * Telegram bot UI: the /start welcome, the inline menu and its callbacks. Pure logic over an injected Telegram API so it
 * can be tested without the network; the webhook route supplies the real grammY API. /check is NOT handled here.
 *
 * Buttons: callback_data is "v1:<action>" (Telegram allows 1-64 bytes); anything else is an invalid or stale button.
 */
export const WELCOME = [
  "Welcome to Vett.",
  "",
  "Vett verifies promotional claims about Solana tokens against onchain evidence.",
  "",
  "Check claims, examine evidence and understand what the blockchain actually shows.",
  "",
  "What would you like to do?",
].join("\n");

export const CHECK_GUIDE = [
  "Check a token promotion",
  "",
  "In a group: reply to the promotion with /check",
  "In a private chat: send /check followed by the promotion text, for example:",
  "/check LP locked, dev holds 0%, 5k holders. CA: <token address>",
  "",
  "The token address (or a Pump.fun, Axiom, Dexscreener or GMGN link that contains it) can be in the text. You can also start with the address: /check <token address> <promotion text>.",
  "",
  "No promotion text? Send /check <token address> on its own and Vett opens the token's case file: the seven promises most promotions make, tested against the data.",
  "",
  "Vett reads the claims in the text and checks each one against onchain data. Hype, news and partnerships have no onchain evidence, so they get no verdict.",
  "On-chain data powered by Coingecko API",
].join("\n");

export const HOW_IT_WORKS = [
  "How Vett works",
  "",
  "Vett checks claims, not people. Each statement in a promotion is tested on its own.",
  "",
  "1. Read: the text is split into individual claims, for example “LP locked”, “dev holds 0%” or “market cap $1M”. A language model only extracts them; it never decides what is true.",
  "2. Fetch: Vett reads live onchain data for the token from the Coingecko onchain API and Solana.",
  "3. Decide: fixed, versioned rules compare each claim with the data and answer Supported, Contradicted or Can’t verify (when the data is missing or no onchain evidence exists, such as news or partnerships).",
  "4. Seal: the result is hashed and written to Solana, so anyone can check that the card was not edited afterwards.",
  "",
  "Point-in-time data, not investment advice. Vett describes data, never people.",
  "On-chain data powered by Coingecko API",
].join("\n");

export const NUDGE = [
  "I check the claims in Solana token promotions.",
  "",
  "To check one, send /check followed by the promotion text, or reply to a promotion with /check. Use the menu below for more.",
].join("\n");

const STALE = "That button is no longer available. Send /start for the menu.";

export type InlineButton = { text: string; callback_data: string } | { text: string; url: string };
export type Keyboard = { inline_keyboard: InlineButton[][] };

/** Actions a button can carry. */
export const ACTIONS = ["check", "how", "home"] as const;
export type Action = (typeof ACTIONS)[number];
const cb = (a: Action) => `v1:${a}`;
export const parseAction = (data: string | undefined): Action | null => {
  const m = /^v1:([a-z]{1,16})$/.exec(data ?? "");
  return m && (ACTIONS as readonly string[]).includes(m[1]) ? (m[1] as Action) : null;
};

const BTN = { check: "Check a Token Promotion", how: "How Vett Works", site: "Visit Vett Website", menu: "« Back to menu" } as const;

export const mainMenu = (site: string): Keyboard => ({ inline_keyboard: [
  [{ text: BTN.check, callback_data: cb("check") }],
  [{ text: BTN.how, callback_data: cb("how") }],
  [{ text: BTN.site, url: site }],
] });
const checkMenu = (): Keyboard => ({ inline_keyboard: [[{ text: BTN.how, callback_data: cb("how") }], [{ text: BTN.menu, callback_data: cb("home") }]] });
const howMenu = (site: string): Keyboard => ({ inline_keyboard: [[{ text: BTN.check, callback_data: cb("check") }], [{ text: BTN.site, url: site }], [{ text: BTN.menu, callback_data: cb("home") }]] });

const SCREENS: Record<Action, (site: string) => { text: string; keyboard: Keyboard }> = {
  home: (s) => ({ text: WELCOME, keyboard: mainMenu(s) }),
  check: () => ({ text: CHECK_GUIDE, keyboard: checkMenu() }),
  how: (s) => ({ text: HOW_IT_WORKS, keyboard: howMenu(s) }),
};

/** The slice of the Telegram Bot API this module uses (grammY's `bot.api` satisfies it). */
export interface TgApi {
  sendMessage(chatId: number, text: string, other?: Record<string, unknown>): Promise<unknown>;
  editMessageText(chatId: number, messageId: number, text: string, other?: Record<string, unknown>): Promise<unknown>;
  answerCallbackQuery(id: string, other?: { text?: string }): Promise<unknown>;
}

export interface UiUpdate {
  message?: { message_id: number; chat: { id: number; type: string }; text?: string };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number; type: string } } };
}
export type UiResult = "start" | "callback" | "stale_callback" | "nudge" | "ignored" | "throttled";

const OPTS = { link_preview_options: { is_disabled: true } };
const START = /^\/start(?:@(\w+))?(?:\s|$)/i;
/** True when a slash command is addressed to some other bot sharing the group ("/start@OtherBot"). */
const forOtherBot = (suffix: string | undefined) => Boolean(suffix) && suffix!.toLowerCase() !== TELEGRAM_BOT.toLowerCase();
export const isCheckCommand = (text: string | undefined) => /^\/check(@\w+)?(\s|$)/i.test(text ?? "");
/** Telegram says this when an edit would not change the message: harmless. */
const harmless = (e: unknown) => /message is not modified/i.test(e instanceof Error ? e.message : String(e));

export async function handleUi(upd: UiUpdate, d: { api: TgApi; site: string; allow: (chatId: number) => Promise<boolean> }): Promise<UiResult> {
  const cq = upd.callback_query;
  if (cq) {
    const action = parseAction(cq.data);
    // Always answer, so the button stops spinning; unknown data (old keyboards, tampering) gets a short notice.
    if (!action || !cq.message) { await d.api.answerCallbackQuery(cq.id, { text: STALE }).catch(() => {}); return "stale_callback"; }
    const { chat, message_id } = cq.message;
    if (!(await d.allow(chat.id))) { await d.api.answerCallbackQuery(cq.id).catch(() => {}); return "throttled"; }
    await d.api.answerCallbackQuery(cq.id).catch(() => {});
    const s = SCREENS[action](d.site);
    try { await d.api.editMessageText(chat.id, message_id, s.text, { ...OPTS, reply_markup: s.keyboard }); }
    catch (e) {
      if (harmless(e)) return "callback";
      await d.api.sendMessage(chat.id, s.text, { ...OPTS, reply_markup: s.keyboard }).catch(() => {}); // original message gone: send a fresh one
    }
    return "callback";
  }
  const m = upd.message;
  if (!m) return "ignored";
  const start = START.exec(m.text ?? "");
  if (start) {
    if (forOtherBot(start[1])) return "ignored";
    if (!(await d.allow(m.chat.id))) return "throttled";
    const s = SCREENS.home(d.site);
    await d.api.sendMessage(m.chat.id, s.text, { ...OPTS, reply_markup: s.keyboard }); // same for first-time and returning users: the menu is stateless
    return "start";
  }
  // Anything else that is not /check: guide people in private chats; stay silent in groups so ordinary chat is never answered.
  if (m.chat.type === "private" && !isCheckCommand(m.text)) {
    if (!(await d.allow(m.chat.id))) return "throttled";
    await d.api.sendMessage(m.chat.id, NUDGE, { ...OPTS, reply_markup: mainMenu(d.site) });
    return "nudge";
  }
  return "ignored";
}
