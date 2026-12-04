import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/lib/store";
import { newCheckId, runCheck, ensureReceipt, type CheckDeps } from "@/lib/check";
import { canonicalCard, hashCard, memoFor } from "@/lib/card";
import { collectEvidence } from "@/lib/evidence";
import type { Claim } from "@/lib/types";
import { createHash } from "node:crypto";

const TOKEN = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const claims: Claim[] = [
  { type: "dev_holding", operator: "<=", value: 0, unit: "pct", authority: null, span: "dev holds 0%", subject: "dev_wallet" },
  { type: "holder_count", operator: ">=", value: 5000, unit: "count", authority: null, span: "5k holders" },
  { type: "liquidity_locked", operator: ">=", value: 100, unit: "pct", authority: null, span: "LP burned" },
  { type: "top10_share", operator: "<=", value: 30, unit: "pct", authority: null, span: "top10" },
  { type: "other", operator: null, value: null, unit: null, authority: null, span: "CEX listing soon" },
];
const text = "LP burned, dev holds 0%, 5k holders, top10, CEX listing soon";

// Synthetic upstream built from the documented response shape (NOT recorded live data).
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
function upstream(fail: number | null): typeof fetch {
  return (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes("solana.test")) return json(200, { result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: { mintAuthority: null, freezeAuthority: null } } } } } });
    if (fail !== null && !u.includes("/pools/POOL")) return json(fail, { error: "x" });
    if (u.endsWith(`/tokens/${TOKEN}/info`)) return json(200, { data: { attributes: { developer_address: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p", developer_holding_percentage: "31", holders: { count: 100, distribution_percentage: { top_10: "80" }, last_updated: "2026-12-03T11:00:00Z" } } } });
    if (u.endsWith(`/tokens/${TOKEN}/pools`)) return json(200, { data: [{ attributes: { address: "POOL", reserve_in_usd: "1000" }, relationships: { dex: { data: { id: "raydium" } }, base_token: { data: { id: `solana_${TOKEN}` } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } } } }] });
    if (u.includes("/pools/POOL")) return fail !== null ? json(fail, {}) : json(200, { data: { attributes: { locked_liquidity_percentage: "100", reserve_in_usd: "1000" }, relationships: { dex: { data: { id: "raydium" } }, base_token: { data: { id: `solana_${TOKEN}` } } } } });
    return json(404, {});
  }) as unknown as typeof fetch;
}
function deps(store: MemoryStore, fail: number | null, send = async () => "SIG"): CheckDeps {
  return {
    store, rulesVersion: "1.0.0", network: "devnet", log: () => {},
    extract: async () => ({ claims, extractor: "test" }), sendMemo: send,
    collect: (t) => collectEvidence(t, { cg: { key: "k", fetcher: upstream(fail), retryDelayMs: 1, now: () => new Date("2026-12-03T12:00:00Z") }, rpcUrl: "https://solana.test", fetcher: upstream(fail) }),
  };
}
async function run(fail: number | null, send?: () => Promise<string>) {
  const s = new MemoryStore(); const id = newCheckId();
  await s.createCheck({ id, source: "web", inputText: text, tokenAddress: TOKEN, rulesVersion: "1.0.0" });
  await runCheck(id, deps(s, fail, send)); return { s, id, c: (await s.getCheck(id))! };
}

describe("T-07 failure injection: CoinGecko 429/500 -> Can't verify only", () => {
  for (const code of [429, 500]) {
    it(`HTTP ${code} on every CoinGecko endpoint`, async () => {
      const { c } = await run(code);
      expect(c.card).not.toBeNull();
      const v = c.card!.claims.map((x) => x.verdict);
      expect(v).not.toContain("contradicted");
      // authority comes from RPC (healthy) so R-AUTH-type claims could still be decided; none here
      expect(v.every((x) => x === "cant_verify")).toBe(true);
      expect(c.card!.claims.some((x) => x.reason === "EVIDENCE_UNAVAILABLE")).toBe(true);
    });
  }
  it("healthy upstream gives the documented verdicts", async () => {
    const { c } = await run(null);
    const by = Object.fromEntries(c.card!.claims.map((x) => [x.type, x]));
    expect(by.dev_holding.verdict).toBe("contradicted");
    expect(by.dev_holding.actual).toMatchObject({ developerHoldingPct: 31 });
    expect(by.holder_count.verdict).toBe("contradicted");
    expect(by.liquidity_locked.verdict).toBe("supported"); // 100% locked, reserve $1,000, no E6 on raydium (no recent-removal signal)
    expect(by.other.reason).toBe("OUT_OF_SCOPE");
  });
});

describe("T-11 (unit part): hash is recomputable and tamper-evident", () => {
  it("sha256(JCS(card)) matches and any edit changes it", async () => {
    const { c } = await run(null);
    const card = c.card!;
    expect(createHash("sha256").update(canonicalCard(card)).digest("hex")).toBe(c.cardHash);
    const tampered = structuredClone(card); tampered.claims[0].verdict = "supported";
    expect(hashCard(tampered)).not.toBe(c.cardHash);
  });
  it("key order does not matter (JCS)", async () => {
    const { c } = await run(null);
    const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(c.card!).reverse())));
    expect(hashCard(reordered)).toBe(c.cardHash);
  });
});

describe("receipts", () => {
  it("failing sends leave verdicts visible, mark failed after 3, and retry on view", async () => {
    let n = 0;
    const { s, id, c } = await run(null, async () => { n++; throw new Error("rpc down"); });
    expect(c.status).toBe("ruled");
    expect((await s.getReceipt(id))?.status).toBe("failed");
    expect(n).toBe(3);
    await ensureReceipt(id, deps(s, null, async () => "SIG2"));
    const r = await s.getReceipt(id);
    expect(r?.status).toBe("confirmed");
    expect(r?.memo).toBe(memoFor(id, c.cardHash!));
    expect((await s.getCheck(id))?.status).toBe("complete");
  });
});
