import { beforeEach, describe, expect, it, vi } from "vitest";

const log: { m: string; args: unknown[] }[] = [];
let hook: { url: string; allowed_updates?: string[]; pending_update_count: number; last_error_message?: string; last_error_date?: number };
let fail = false;
vi.mock("server-only", () => ({}));
vi.mock("grammy", () => ({
  Bot: class {
    api = {
      getWebhookInfo: async () => { if (fail) throw new Error("Unauthorized for https://api.telegram.org/bot123456:TEST-not-a-real-token/getWebhookInfo"); return hook; },
      getMyCommands: async () => [{ command: "check", description: "x" }],
      setMyCommands: async (...a: unknown[]) => { log.push({ m: "setMyCommands", args: a }); return true; },
      setWebhook: async (...a: unknown[]) => { log.push({ m: "setWebhook", args: a }); hook = { ...hook, allowed_updates: (a[1] as { allowed_updates: string[] }).allowed_updates }; return true; },
    };
  },
}));
process.env.ADMIN_SECRET = "setup-admin";
process.env.PUBLIC_BASE_URL = "https://the-vett.vercel.app";
process.env.TELEGRAM_BOT_TOKEN = "123456:TEST-not-a-real-token";
process.env.TELEGRAM_WEBHOOK_SECRET = "setup-webhook-secret";
const { GET, POST } = await import("@/app/api/telegram/setup/route");
const req = (admin: string | null) => new Request("https://x.test/api/telegram/setup", { method: "POST", headers: admin ? { "x-vett-admin": admin } : {} });

beforeEach(() => { log.length = 0; fail = false; hook = { url: "https://vett-orcin.vercel.app/api/telegram?s=1", allowed_updates: ["message"], pending_update_count: 0 }; });

describe("telegram setup route (operator only)", () => {
  it("is invisible without the admin secret", async () => {
    expect((await GET(req(null))).status).toBe(404);
    expect((await POST(req("wrong"))).status).toBe(404);
    expect(log).toHaveLength(0);
  });
  it("GET reports the webhook without its query string, token or secret", async () => {
    const res = await GET(req("setup-admin")); const txt = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(txt).webhook).toMatchObject({ configured: true, target: "https://vett-orcin.vercel.app/api/telegram", allowedUpdates: ["message"] });
    expect(txt).not.toMatch(/TEST-not-a-real-token|setup-webhook-secret|\?s=1/);
  });
  it("POST sets the commands, moves the webhook to the production URL and extends a restricted allowed_updates, with the same secret_token", async () => {
    const out = await (await POST(req("setup-admin"))).json();
    expect(log[0]).toMatchObject({ m: "setMyCommands" });
    expect((log[0].args[0] as { command: string }[]).map((c) => c.command)).toEqual(["start", "check"]);
    expect(log[1].m).toBe("setWebhook");
    expect(log[1].args[0]).toBe("https://the-vett.vercel.app/api/telegram");
    expect(log[1].args[1]).toEqual({ secret_token: "setup-webhook-secret", allowed_updates: ["message", "callback_query"] });
    expect(out.after.webhook.allowedUpdates).toEqual(["message", "callback_query"]);
    expect(out.changes.join(" ")).toContain("webhook moved to https://the-vett.vercel.app/api/telegram");
    expect(JSON.stringify(out)).not.toMatch(/setup-webhook-secret|TEST-not-a-real-token/);
  });
  it("an empty (default) allowed_updates is not overwritten when the URL moves", async () => {
    hook = { url: "https://vett-orcin.vercel.app/api/telegram", allowed_updates: [], pending_update_count: 0 };
    await POST(req("setup-admin"));
    expect(log[1].args[1]).toEqual({ secret_token: "setup-webhook-secret" });
  });
  it("leaves the webhook alone when it is already on the production URL and delivers callbacks (default or explicit)", async () => {
    for (const allowed of [[], undefined, ["message", "callback_query"]]) {
      log.length = 0; hook = { url: "https://the-vett.vercel.app/api/telegram", allowed_updates: allowed, pending_update_count: 0 };
      await POST(req("setup-admin"));
      expect(log.map((l) => l.m)).toEqual(["setMyCommands"]);
    }
  });
  it("Telegram errors are reported with the token redacted", async () => {
    fail = true;
    const res = await GET(req("setup-admin")); const txt = await res.text();
    expect(res.status).toBe(502);
    expect(txt).toContain("bot<redacted>");
    expect(txt).not.toContain("TEST-not-a-real-token");
  });
});
