import { describe, expect, it } from "vitest";
import { ACTIONS, CHECK_GUIDE, HOW_IT_WORKS, NUDGE, WELCOME, handleUi, isCheckCommand, mainMenu, parseAction, type TgApi, type UiUpdate } from "@/lib/tgbot";

const SITE = "https://the-vett.vercel.app";
type Call = { m: "send" | "edit" | "answer"; args: unknown[] };
function fake(over: Partial<TgApi> = {}) {
  const calls: Call[] = [];
  const api: TgApi = {
    sendMessage: async (...a) => { calls.push({ m: "send", args: a }); return {}; },
    editMessageText: async (...a) => { calls.push({ m: "edit", args: a }); return {}; },
    answerCallbackQuery: async (...a) => { calls.push({ m: "answer", args: a }); return true; },
    ...over,
  };
  return { api, calls };
}
const allow = async () => true;
const priv = (text?: string): UiUpdate => ({ message: { message_id: 7, chat: { id: 111, type: "private" }, text } });
const group = (text?: string): UiUpdate => ({ message: { message_id: 8, chat: { id: -100222, type: "supergroup" }, text } });
const press = (data?: string, withMessage = true): UiUpdate => ({ callback_query: { id: "cq1", data, ...(withMessage ? { message: { message_id: 9, chat: { id: 111, type: "private" } } } : {}) } });
const flat = (k: { inline_keyboard: { text: string }[][] }) => k.inline_keyboard.flat().map((b) => b.text);

describe("welcome text and menu", () => {
  it("uses the requested welcome text exactly", () => {
    expect(WELCOME).toBe("Welcome to Vett.\n\nVett verifies promotional claims about Solana tokens against onchain evidence.\n\nCheck claims, examine evidence and understand what the blockchain actually shows.\n\nWhat would you like to do?");
  });
  it("has exactly the three requested buttons; callbacks fit Telegram's 64 bytes; the website is an https URL", () => {
    const k = mainMenu(SITE);
    expect(flat(k)).toEqual(["Check a Token Promotion", "How Vett Works", "Visit Vett Website"]);
    for (const b of k.inline_keyboard.flat()) {
      if ("callback_data" in b) { expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64); expect(parseAction(b.callback_data)).not.toBeNull(); }
      else expect(b.url).toBe(SITE);
    }
    expect(JSON.stringify(k)).not.toMatch(/keyboard"\s*:\s*\[\[\{"text":"[^"]*"\}\]\]/); // inline keyboard, never a reply keyboard
    expect(Object.keys(k)).toEqual(["inline_keyboard"]);
  });
  it("texts stay within Telegram's limit, name no unbuilt feature and describe data, never people", () => {
    for (const t of [WELCOME, CHECK_GUIDE, HOW_IT_WORKS, NUDGE]) { expect(t.length).toBeLessThan(4096); expect(t).not.toMatch(/scam|rug\b|guarantee|score/i); }
    expect(HOW_IT_WORKS).toMatch(/Supported, Contradicted or Can’t verify/);
    expect(CHECK_GUIDE).toContain("/check");
  });
});

describe("/start", () => {
  it("private chat: one message with the welcome and the menu", async () => {
    const { api, calls } = fake();
    expect(await handleUi(priv("/start"), { api, site: SITE, allow })).toBe("start");
    expect(calls).toHaveLength(1);
    expect(calls[0].m).toBe("send");
    expect(calls[0].args.slice(0, 2)).toEqual([111, WELCOME]);
    expect((calls[0].args[2] as { reply_markup: unknown }).reply_markup).toEqual(mainMenu(SITE));
  });
  it("first-time and returning users get the same stateless menu, also with a deep-link payload", async () => {
    for (const text of ["/start", "/start", "/start ref123", "/START", "/start@VettCheckBot"]) {
      const { api, calls } = fake();
      expect(await handleUi(priv(text), { api, site: SITE, allow })).toBe("start");
      expect(calls[0].args[1]).toBe(WELCOME);
    }
  });
  it("group: answers /start@VettCheckBot, ignores /start addressed to another bot", async () => {
    const a = fake(); expect(await handleUi(group("/start@VettCheckBot"), { api: a.api, site: SITE, allow })).toBe("start");
    const b = fake(); expect(await handleUi(group("/start@SomeOtherBot"), { api: b.api, site: SITE, allow })).toBe("ignored"); expect(b.calls).toHaveLength(0);
  });
  it("a throttled chat gets nothing instead of a flood", async () => {
    const { api, calls } = fake();
    expect(await handleUi(priv("/start"), { api, site: SITE, allow: async () => false })).toBe("throttled");
    expect(calls).toHaveLength(0);
  });
});

describe("buttons (callback queries)", () => {
  it("every action answers the query and edits the menu message in place", async () => {
    for (const action of ACTIONS) {
      const { api, calls } = fake();
      expect(await handleUi(press(`v1:${action}`), { api, site: SITE, allow })).toBe("callback");
      expect(calls[0].m).toBe("answer");
      expect(calls[0].args).toEqual(["cq1"]);
      expect(calls[1].m).toBe("edit");
      expect(calls[1].args.slice(0, 2)).toEqual([111, 9]);
    }
  });
  it("Check a Token Promotion explains /check; How Vett Works explains the process; both can go back", async () => {
    const check = fake(); await handleUi(press("v1:check"), { api: check.api, site: SITE, allow });
    expect(check.calls[1].args[2]).toBe(CHECK_GUIDE);
    expect(flat((check.calls[1].args[3] as { reply_markup: never }).reply_markup)).toContain("« Back to menu");
    const how = fake(); await handleUi(press("v1:how"), { api: how.api, site: SITE, allow });
    expect(how.calls[1].args[2]).toBe(HOW_IT_WORKS);
    expect(flat((how.calls[1].args[3] as { reply_markup: never }).reply_markup)).toEqual(["Check a Token Promotion", "Visit Vett Website", "« Back to menu"]);
    const home = fake(); await handleUi(press("v1:home"), { api: home.api, site: SITE, allow });
    expect(home.calls[1].args[2]).toBe(WELCOME);
  });
  it("invalid, stale or tampered callbacks only get a short notice and change nothing", async () => {
    for (const data of [undefined, "", "check", "v2:check", "v1:", "v1:drop table", "v1:CHECK", "v1:../../x", "x".repeat(60)]) {
      const { api, calls } = fake();
      expect(await handleUi(press(data), { api, site: SITE, allow })).toBe("stale_callback");
      expect(calls).toHaveLength(1);
      expect(calls[0].m).toBe("answer");
      expect(calls[0].args[0]).toBe("cq1");
      expect((calls[0].args[1] as { text: string }).text).toContain("/start");
    }
  });
  it("a press with no message (inline-mode) is answered, not edited", async () => {
    const { api, calls } = fake();
    expect(await handleUi(press("v1:how", false), { api, site: SITE, allow })).toBe("stale_callback");
    expect(calls.map((c) => c.m)).toEqual(["answer"]);
  });
  it("'message is not modified' is harmless; a deleted menu message is replaced with a new one; Telegram errors never throw", async () => {
    const same = fake({ editMessageText: async () => { throw new Error("Bad Request: message is not modified"); } });
    expect(await handleUi(press("v1:how"), { api: same.api, site: SITE, allow })).toBe("callback");
    expect(same.calls.some((c) => c.m === "send")).toBe(false);
    const gone = fake({ editMessageText: async () => { throw new Error("Bad Request: message to edit not found"); } });
    expect(await handleUi(press("v1:how"), { api: gone.api, site: SITE, allow })).toBe("callback");
    expect(gone.calls.some((c) => c.m === "send")).toBe(true);
    const down = fake({ answerCallbackQuery: async () => { throw new Error("network"); } });
    await expect(handleUi(press("v1:how"), { api: down.api, site: SITE, allow })).resolves.toBe("callback");
  });
  it("a throttled chat still gets its button press answered (no stuck spinner) but no edit", async () => {
    const { api, calls } = fake();
    expect(await handleUi(press("v1:how"), { api, site: SITE, allow: async () => false })).toBe("throttled");
    expect(calls.map((c) => c.m)).toEqual(["answer"]);
  });
});

describe("unexpected messages", () => {
  it("private chat: plain text, unknown commands and non-text get a short guide with the menu", async () => {
    for (const text of ["hello", "/help", "/foo bar", undefined]) {
      const { api, calls } = fake();
      expect(await handleUi(priv(text), { api, site: SITE, allow })).toBe("nudge");
      expect(calls[0].args[1]).toBe(NUDGE);
    }
  });
  it("group chat: ordinary messages and unknown commands are never answered", async () => {
    for (const text of ["gm", "/help", "buy now", undefined]) {
      const { api, calls } = fake();
      expect(await handleUi(group(text), { api, site: SITE, allow })).toBe("ignored");
      expect(calls).toHaveLength(0);
    }
  });
  it("/check is never handled here, in any chat type", async () => {
    expect(isCheckCommand("/check LP locked")).toBe(true);
    expect(isCheckCommand("/check@VettCheckBot")).toBe(true);
    expect(isCheckCommand("/checkout")).toBe(false);
    for (const u of [priv("/check LP locked"), group("/check@VettCheckBot")]) {
      const { api, calls } = fake();
      expect(await handleUi(u, { api, site: SITE, allow })).toBe("ignored");
      expect(calls).toHaveLength(0);
    }
  });
});
