import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The real webhook route (app/api/telegram/route.ts) with Telegram, the store and the check pipeline replaced by recorders.
 * Covers: auth, malformed input, update dedupe, /start, every button, bad callbacks, nudges, and /check still working.
 */
const calls: { m: string; args: unknown[] }[] = [];
const pending: Promise<unknown>[] = [];
const seen = new Set<number>();
const created: unknown[] = [];
const ran: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => { pending.push(fn()); } }));
vi.mock("grammy", () => ({
  Bot: class {
    api = {
      sendMessage: async (...a: unknown[]) => { calls.push({ m: "send", args: a }); return { message_id: 500 }; },
      editMessageText: async (...a: unknown[]) => { calls.push({ m: "edit", args: a }); return {}; },
      answerCallbackQuery: async (...a: unknown[]) => { calls.push({ m: "answer", args: a }); return true; },
    };
  },
}));
const UN = { state: "unavailable", reason: "HTTP_500" } as const;
vi.mock("@/lib/services", () => ({
  deps: () => ({ collect: async () => ({ evidence: { now: "2026-12-05T10:00:00Z", noPool: false, info: UN, pool: UN, liq: UN, authority: UN }, pool: null, dex: null }) }),
  store: () => ({
    firstSeen: async (id: number) => (seen.has(id) ? false : (seen.add(id), true)),
    hit: async () => 1,
    createCheck: async (...a: unknown[]) => { created.push(a); return {}; },
    getCheck: async () => ({ id: "X" }),
    getReceipt: async () => null,
  }),
}));
vi.mock("@/lib/check", () => ({ newCheckId: () => "01M0000000000000000000000T", runCheck: async (id: string) => { ran.push(id); } }));
vi.mock("@/lib/resolve", () => ({ resolveAddresses: async (a: string[]) => (a.length === 0 ? { ok: false, error: "NOT_A_TOKEN" } : a.length > 1 ? { ok: false, error: "AMBIGUOUS_TOKEN", candidates: a } : { ok: true, token: a[0] }), parseAndResolve: async (raw: { text: string; tokenAddress?: string }) => (raw.text.length < 5 ? { ok: false, error: "INVALID_ADDRESS" } : { ok: true, text: raw.text, token: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", visibility: "unlisted" }) }));
vi.mock("@/lib/view", () => ({
  publicCheck: () => ({ id: "01M0000000000000000000000T", createdAt: "2026-12-05T10:00:00Z", checkedAt: "2026-12-05T10:00:00Z", rulesVersion: "2.2.0", provenance: { visibility: "unlisted" }, errorCode: null,
    claims: [{ type: "holder_count", span: "5k holders", verdict: "contradicted", reason: "COUNT_MISMATCH", actual: { holdersCount: 21 } }] }),
}));

process.env.TELEGRAM_WEBHOOK_SECRET = "route-test-secret";
process.env.TELEGRAM_BOT_TOKEN = "123456:TEST-not-a-real-token";
process.env.PUBLIC_BASE_URL = "https://the-vett.vercel.app";
const { POST } = await import("@/app/api/telegram/route");
const { WELCOME, HOW_IT_WORKS, CHECK_GUIDE, NUDGE } = await import("@/lib/tgbot");

let uid = 1000;
async function send(body: unknown, secret: string | null = "route-test-secret") {
  const res = await POST(new Request("https://x.test/api/telegram", { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "x-telegram-bot-api-secret-token": secret } : {}) }, body: JSON.stringify(body) }));
  await Promise.all(pending.splice(0));
  return { status: res.status, json: await res.json().catch(() => null) };
}
const msg = (text: string | undefined, chat = { id: 111, type: "private" }, extra: object = {}) => ({ update_id: ++uid, message: { message_id: 42, chat, text, ...extra } });
const cbq = (data: string | undefined) => ({ update_id: ++uid, callback_query: { id: "cq-1", ...(data !== undefined ? { data } : {}), message: { message_id: 43, chat: { id: 111, type: "private" } } } });
const GROUP = { id: -1001234567890, type: "supergroup" };

beforeEach(() => { calls.length = 0; created.length = 0; ran.length = 0; });

describe("webhook security and robustness", () => {
  it("wrong or missing secret → 401 and Telegram is never contacted", async () => {
    expect((await send(msg("/start"), "wrong")).status).toBe(401);
    expect((await send(msg("/start"), null)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it("malformed or unsupported updates are acknowledged and ignored", async () => {
    expect((await send({ nonsense: true })).status).toBe(200);
    expect((await send({ update_id: -5 })).status).toBe(200);
    expect((await send({ update_id: ++uid, edited_message: { message_id: 1, chat: { id: 1, type: "private" }, text: "/start" } })).status).toBe(200);
    expect((await send({ update_id: ++uid, callback_query: { id: 5, data: "v1:how" } })).status).toBe(200); // wrong types
    expect(calls).toHaveLength(0);
  });
  it("Telegram's retries are processed once", async () => {
    const u = msg("/start");
    expect((await send(u)).json).toEqual({ ok: true });
    expect((await send(u)).json).toEqual({ ok: true, duplicate: true });
    expect(calls.filter((c) => c.m === "send")).toHaveLength(1);
  });
});

describe("/start and the menu through the webhook", () => {
  it("private /start sends the welcome with the three buttons", async () => {
    await send(msg("/start"));
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0]).toBe(111);
    expect(calls[0].args[1]).toBe(WELCOME);
    const kb = (calls[0].args[2] as { reply_markup: { inline_keyboard: { text: string; url?: string }[][] } }).reply_markup.inline_keyboard;
    expect(kb.flat().map((b) => b.text)).toEqual(["Check a Token Promotion", "How Vett Works", "Visit Vett Website"]);
    expect(kb.flat().find((b) => b.url)?.url).toBe("https://the-vett.vercel.app");
  });
  it("group /start@VettCheckBot works; /start for another bot is ignored", async () => {
    await send(msg("/start@VettCheckBot", GROUP));
    expect(calls[0].args[0]).toBe(GROUP.id);
    calls.length = 0;
    await send(msg("/start@OtherBot", GROUP));
    expect(calls).toHaveLength(0);
  });
  it("each button: answers the press and edits the same message", async () => {
    await send(cbq("v1:how"));
    expect(calls.map((c) => c.m)).toEqual(["answer", "edit"]);
    expect(calls[1].args.slice(0, 3)).toEqual([111, 43, HOW_IT_WORKS]);
    calls.length = 0; await send(cbq("v1:check"));
    expect(calls[1].args[2]).toBe(CHECK_GUIDE);
    calls.length = 0; await send(cbq("v1:home"));
    expect(calls[1].args[2]).toBe(WELCOME);
  });
  it("invalid callback data and callbacks without a message get a notice only", async () => {
    await send(cbq("garbage"));
    expect(calls.map((c) => c.m)).toEqual(["answer"]);
    calls.length = 0;
    await send({ update_id: ++uid, callback_query: { id: "cq-2", data: "v1:how" } });
    expect(calls.map((c) => c.m)).toEqual(["answer"]);
  });
  it("private chat nudge for stray messages; groups stay silent", async () => {
    await send(msg("hello there"));
    expect(calls[0].args[1]).toBe(NUDGE);
    calls.length = 0;
    await send(msg("hello group", GROUP));
    await send(msg("/unknown", GROUP));
    expect(calls).toHaveLength(0);
  });
});

describe("/check is unchanged", () => {
  it("private /check runs a check, records it as an unlisted Telegram check and edits the waiting message with the card", async () => {
    await send(msg("/check 5k holders and LP locked, bidding this"));
    expect(calls.map((c) => c.m)).toEqual(["send", "edit"]);
    expect(String(calls[0].args[1])).toContain("Checking the claims");
    expect(String(calls[1].args[2])).toContain("Vett: 1 claim checked, 1 contradicted");
    expect(String(calls[1].args[2])).toContain("On-chain data powered by Coingecko API");
    expect(ran).toEqual(["01M0000000000000000000000T"]);
    const [, row] = created[0] as [string, { source: string; sourceKind: string; visibility: string; platform: string }];
    expect(row).toMatchObject({ source: "telegram", sourceKind: "user_telegram", visibility: "unlisted", platform: "telegram" });
  });
  it("group /check replying to a promotion answers under that promotion", async () => {
    await send(msg("/check@VettCheckBot", GROUP, { reply_to_message: { message_id: 30, text: "LP locked, 5k holders, dev holds 0%" } }));
    expect(calls[0].args[0]).toBe(GROUP.id);
    expect((calls[0].args[2] as { reply_parameters: { message_id: number } }).reply_parameters.message_id).toBe(30);
    expect(ran).toHaveLength(1);
  });
  it("/check without text still shows the usage line", async () => {
    await send(msg("/check"));
    expect(String(calls[0].args[1])).toContain("Reply to a promotion with /check");
    expect(ran).toHaveLength(0);
  });
});

describe("/check with only an address or link (the token case file)", () => {
  const ADDR = "YdfJ52zyyGg4wXsDwKQmr1qxQubhYcoJPHs8XAPpump"; // the address from the user's real message
  it("'/check <address>' answers with the token's case file instead of a usage line", async () => {
    await send(msg(`/check ${ADDR}`));
    expect(calls.map((c) => c.m)).toEqual(["send", "edit"]);
    expect(String(calls[0].args[1])).toContain("case file");
    const out = String(calls[1].args[2]);
    expect(out).toContain("Vett case file:");
    expect(out).toContain("not claims anyone made about it");
    expect(out.match(/Can’t verify ·/g)).toHaveLength(7); // all seven promises, here Can't verify because the fake evidence is unavailable
    expect(out).toContain("(Data unavailable)"); // every Can't verify line says why
    expect(out).toContain(`https://the-vett.vercel.app/t/${ADDR}`);
    expect(out).toContain("On-chain data powered by Coingecko API");
    expect(ran).toHaveLength(0); // no promotion check, nothing stored, nothing sealed
    expect(created).toHaveLength(0);
  });
  it("a link, or /check replying to a bare address, is the same", async () => {
    await send(msg(`/check https://pump.fun/coin/${ADDR}`));
    expect(String(calls[1].args[2])).toContain("Vett case file:");
    calls.length = 0;
    await send(msg("/check", GROUP, { reply_to_message: { message_id: 30, text: ADDR } }));
    expect(String(calls[1].args[2])).toContain("Vett case file:");
    expect((calls[0].args[2] as { reply_parameters: { message_id: number } }).reply_parameters.message_id).toBe(30);
  });
  it("two different tokens ask which one; a promotion with text is still a promotion check", async () => {
    const OTHER = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    await send(msg(`/check ${ADDR} ${OTHER}`));
    expect(String(calls[0].args[1])).toContain("more than one token");
    calls.length = 0; ran.length = 0;
    await send(msg(`/check ${ADDR} LP locked and 5k holders, bidding this`));
    expect(ran).toHaveLength(1);
  });
});
