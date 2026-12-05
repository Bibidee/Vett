import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { runMigrations } from "@/lib/db/migrations";
import { pgliteDb } from "@/lib/db/sql";
import { sqlStore } from "@/lib/db/store-sql";
import { ensureReceipt, newCheckId, runCheck, RECEIPT_MAX_ATTEMPTS, type CheckDeps } from "@/lib/check";
import { canonicalCard, hashCard, memoFor } from "@/lib/card";
import { collectEvidence } from "@/lib/evidence";
import type { ChainStatus, MemoSender } from "@/lib/receipt";
import type { Store } from "@/lib/store";
import type { Claim } from "@/lib/types";

const TOKEN = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const SIGNER = "CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m";
const claims: Claim[] = [
  { type: "dev_holding", operator: "<=", value: 0, unit: "pct", authority: null, span: "dev holds 0%", subject: "dev_wallet", modality: "asserted" },
  { type: "holder_count", operator: ">=", value: 5000, unit: "count", authority: null, span: "5k holders", modality: "asserted" },
  { type: "liquidity_locked", operator: ">=", value: 95, unit: "pct", authority: null, span: "LP locked", modality: "asserted" },
  { type: "top10_share", operator: "<=", value: 30, unit: "pct", authority: null, span: "top10", modality: "asserted" },
  { type: "other", operator: null, value: null, unit: null, authority: null, span: "CEX listing soon" },
];
const text = "LP locked, dev holds 0%, 5k holders, top10, CEX listing soon";

// Synthetic upstream built from the documented response shapes (NOT recorded live data).
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
function upstream(fail: number | null): typeof fetch {
  return (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes("solana.test")) return json(200, { result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: { mintAuthority: null, freezeAuthority: null } } } } } });
    if (fail !== null) return json(fail, { error: "x" });
    if (u.endsWith(`/tokens/${TOKEN}/info`)) return json(200, { data: { attributes: { developer_address: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p", developer_holding_percentage: "31", holders: { count: 100, distribution_percentage: { top_10: "80" }, last_updated: "2026-12-03T11:00:00Z" } } } });
    if (u.endsWith(`/tokens/${TOKEN}/pools`)) return json(200, { data: [{ attributes: { address: "POOL", reserve_in_usd: "5000" }, relationships: { dex: { data: { id: "raydium" } }, base_token: { data: { id: `solana_${TOKEN}` } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } } } }] });
    if (u.includes("/ohlcv/")) return json(200, { data: { attributes: { ohlcv_list: [] } } });
    if (u.includes("/pools/POOL")) return json(200, { data: { attributes: { locked_liquidity_percentage: "100", reserve_in_usd: "5000" }, relationships: { dex: { data: { id: "raydium" } }, base_token: { data: { id: `solana_${TOKEN}` } } } } });
    return json(404, {});
  }) as unknown as typeof fetch;
}

/** In-memory chain: counts broadcasts; status of a signature follows `land`. */
function fakeSender(o: { land?: ChainStatus; sendThrows?: boolean; delayMs?: number } = {}) {
  let n = 0; const sent: string[] = []; const landed = new Set<string>();
  const s: MemoSender & { sent: string[] } = {
    signer: SIGNER, sent,
    prepare: async () => ({ signature: `SIG${++n}`, raw: Buffer.from(""), lastValidBlockHeight: 0 }),
    send: async (p) => { if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs)); if (o.sendThrows) throw new Error("rpc down"); sent.push(p.signature); landed.add(p.signature); },
    status: async (sig) => (landed.has(sig) ? (o.land ?? "confirmed") : "unknown"),
    blockHeight: async () => 0,
  };
  return s;
}
async function newStore(): Promise<Store> { const db = pgliteDb(new PGlite() as never); await runMigrations(db); return sqlStore(db); }
function deps(store: Store, fail: number | null, sender: MemoSender | null = fakeSender()): CheckDeps {
  return {
    store, rulesVersion: "2.0.0", network: "devnet", log: () => {}, sender, sleep: async () => {}, confirmTimeoutMs: 50,
    extract: async () => ({ claims, extractor: "test" }),
    collect: (t) => collectEvidence(t, { cg: { key: "k", fetcher: upstream(fail), retryDelayMs: 1, now: () => new Date("2026-12-03T12:00:00Z") }, rpcUrl: "https://solana.test", fetcher: upstream(fail) }),
  };
}
async function run(fail: number | null, sender?: MemoSender | null, store?: Store) {
  const s = store ?? await newStore(); const id = newCheckId();
  await s.createCheck(id, { text, token: TOKEN, source: "web", sourceKind: "founder_test", visibility: "public" }, "2.0.0");
  await runCheck(id, deps(s, fail, sender === undefined ? fakeSender() : sender));
  return { s, id, c: (await s.getCheck(id))! };
}

describe("T-07 failure injection: CoinGecko 429/500 -> Can't verify only", () => {
  for (const code of [429, 500]) {
    it(`HTTP ${code} on every CoinGecko endpoint`, async () => {
      const { c } = await run(code);
      const v = c.card!.claims.map((x) => x.verdict);
      expect(v).not.toContain("contradicted");
      expect(v.every((x) => x === "cant_verify")).toBe(true);
    });
  }
  it("healthy upstream gives the documented verdicts and a v2 card", async () => {
    const { c } = await run(null);
    const by = Object.fromEntries(c.card!.claims.map((x) => [x.type, x]));
    expect(by.dev_holding.verdict).toBe("contradicted");
    expect(by.holder_count.verdict).toBe("contradicted");
    expect(by.liquidity_locked.verdict).toBe("supported");
    expect(by.other.reason).toBe("OUT_OF_SCOPE");
    expect(c.card!.v).toBe(2);
    expect(c.card!.seal).toEqual({ network: "devnet", signer: SIGNER, memoVersion: "v2" });
    expect(c.card!.manifest?.ruleset).toBe("2.2.0");
    expect(c.card!.manifest?.evidence.map((e) => e.key)).toEqual(expect.arrayContaining(["info", "pool", "authority"]));
  });
});

describe("T-11 (unit part): hash is recomputable and tamper-evident", () => {
  it("sha256(JCS(card)) matches; any edit changes it; key order does not", async () => {
    const { c } = await run(null);
    expect(createHash("sha256").update(canonicalCard(c.card!)).digest("hex")).toBe(c.cardHash);
    const t = structuredClone(c.card!); t.claims[0].verdict = "supported";
    expect(hashCard(t)).not.toBe(c.cardHash);
    expect(hashCard(JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(c.card!).reverse()))))).toBe(c.cardHash);
  });
  it("a sealed card is never overwritten", async () => {
    const { s, id, c } = await run(null);
    await s.saveRuled(id, [], [], { ...c.card!, text: "tampered" }, "f".repeat(64));
    const again = (await s.getCheck(id))!;
    expect(again.cardHash).toBe(c.cardHash); expect(again.card!.text).toBe(text);
    await s.patchCheck(id, { status: "failed" });
    expect((await s.getCheck(id))!.status).toBe("complete");
  });
});

describe("receipts v2: lease, persisted signature, bounded retries (A-17)", () => {
  it("confirmed receipt with v2 memo; check complete", async () => {
    const snd = fakeSender();
    const { s, id, c } = await run(null, snd);
    const r = (await s.getReceipt(id))!;
    expect(r.status).toBe("confirmed"); expect(r.memo).toBe(memoFor(id, c.cardHash!, "v2")); expect(snd.sent).toHaveLength(1);
    expect(c.status).toBe("complete");
  });
  it("10 concurrent ensureReceipt calls broadcast exactly once", async () => {
    const snd = fakeSender({ delayMs: 20 });
    const { s, id } = await run(null, null); // sealed, no receipt yet
    const d = { ...deps(s, null, snd) };
    await Promise.all(Array.from({ length: 10 }, () => ensureReceipt(id, d)));
    expect(snd.sent).toHaveLength(1);
    expect((await s.getReceipt(id))!.status).toBe("confirmed");
  });
  it("a stored signature that landed is reconciled, not resent", async () => {
    const snd = fakeSender({ land: "unknown" as ChainStatus });
    const { s, id } = await run(null, null);
    await ensureReceipt(id, deps(s, null, snd)); // sends, never confirms within timeout
    expect(snd.sent).toHaveLength(1);
    // chain now reports it confirmed; lease expired
    const later = { ...snd, status: async () => "confirmed" as ChainStatus };
    const db = s as unknown as { getReceipt: Store["getReceipt"] };
    expect((await db.getReceipt(id))!.status).toBe("submitted");
    await (s as Store).releaseReceipt(id, -1);
    await ensureReceipt(id, deps(s, null, later));
    expect(snd.sent).toHaveLength(1);
    expect((await s.getReceipt(id))!.status).toBe("confirmed");
  });
  it("failing sends: verdicts stay; attempts capped at RECEIPT_MAX_ATTEMPTS; backoff blocks hot retries", async () => {
    const snd = fakeSender({ sendThrows: true });
    const { s, id, c } = await run(null, snd);
    expect(c.status).toBe("ruled"); expect(c.card).not.toBeNull();
    expect((await s.getReceipt(id))!.attempts).toBe(1);
    expect(await ensureReceipt(id, deps(s, null, snd))).toBe("busy"); // still in backoff
    for (let i = 0; i < 10; i++) { await s.releaseReceipt(id, -1); await ensureReceipt(id, deps(s, null, snd)); }
    const r = (await s.getReceipt(id))!;
    expect(r.attempts).toBe(RECEIPT_MAX_ATTEMPTS); expect(r.status).toBe("failed");
  });
  it("no receipt key: check completes without a receipt and the card has no seal", async () => {
    const { s, id, c } = await run(null, null);
    expect(c.card!.v).toBe(1); expect(c.card!.seal).toBeUndefined(); expect(await s.getReceipt(id)).toBeNull();
  });
});

describe("promotions, history, visibility, dedupe", () => {
  it("identical public text + token → same promotion, second check is a recheck", async () => {
    const s = await newStore();
    const a = await s.createCheck(newCheckId(), { text, token: TOKEN, source: "web", sourceKind: "user_web", visibility: "public" }, "2.0.0");
    const b = await s.createCheck(newCheckId(), { text, token: TOKEN, source: "web", sourceKind: "user_web", visibility: "public" }, "2.0.0");
    expect(b.promotionId).toBe(a.promotionId); expect([a.kind, b.kind]).toEqual(["initial", "recheck"]);
  });
  it("unlisted never merges and never appears in feed, stats or ledger", async () => {
    const s = await newStore();
    const { id } = await run(null, null, s);
    const u = newCheckId();
    await s.createCheck(u, { text, token: TOKEN, source: "telegram", sourceKind: "user_telegram", visibility: "unlisted" }, "2.0.0");
    await runCheck(u, deps(s, null, null));
    expect((await s.listRecent(10)).map((r) => r.id)).toEqual([id]);
    expect((await s.ledgerRows(10)).map((r) => r.checkId)).toEqual([id]);
    expect((await s.stats()).checks).toBe(1);
    expect((await s.getCheck(u))!.promotion.visibility).toBe("unlisted");
  });
  it("createRecheck links to the previous check and leaves it untouched", async () => {
    const s = await newStore();
    const { id, c } = await run(null, null, s);
    const r = newCheckId();
    expect(await s.createRecheck(r, c.promotionId, "2.0.0")).toEqual({ previousCheckId: id });
    await runCheck(r, deps(s, null, null));
    const hist = await s.promotionChecks(c.promotionId);
    expect(hist.map((h) => [h.id, h.kind])).toEqual([[id, "initial"], [r, "recheck"]]);
    expect((await s.getCheck(id))!.cardHash).toBe(c.cardHash);
  });
  it("Telegram update ids are processed once", async () => {
    const s = await newStore();
    expect(await s.firstSeen(42)).toBe(true); expect(await s.firstSeen(42)).toBe(false); expect(await s.firstSeen(43)).toBe(true);
  });
  it("rate limit counter is atomic per bucket (T-09)", async () => {
    const s = await newStore();
    const n = await Promise.all(Array.from({ length: 21 }, () => s.hit("ip:a", 3600)));
    expect(Math.max(...n)).toBe(21); expect(new Set(n).size).toBe(21);
  });
});
