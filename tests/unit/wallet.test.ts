import { describe, expect, it } from "vitest";
import { parseMulti, parseTokenAccounts, readWallet } from "@/lib/wallet";
import { COMMON_PROMISES, caseLines, promiseClaim } from "@/lib/casefile";
import type { EvidenceSet } from "@/lib/types";

const MINT_A = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const MINT_B = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const OWNER = "CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m";
const acct = (mint: string, amount: string, decimals: number) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { amount, decimals } } } } } });

describe("wallet parsing", () => {
  it("drops zero balances and malformed accounts", () => {
    const r = parseTokenAccounts({ value: [acct(MINT_A, "100000", 5), acct(MINT_B, "0", 6), acct(MINT_B, "-1", 6), { account: {} }] }, "spl-token");
    expect(r).toEqual([{ mint: MINT_A, raw: 100000n, decimals: 5, program: "spl-token" }]);
    expect(parseTokenAccounts({ nope: 1 }, "spl-token")).toBeNull();
  });
  it("parses the multi-token response strictly", () => {
    const m = parseMulti({ data: [{ attributes: { address: MINT_A, symbol: "Bonk", price_usd: "0.0000017", total_reserve_in_usd: "1250851.2643611966933834595405", fdv_usd: "x", image_url: "http://insecure" } }] });
    expect(m.get(MINT_A)).toMatchObject({ symbol: "Bonk", priceUsd: 0.0000017, fdvUsd: null, imageUrl: null });
    expect(m.get(MINT_A)?.liquidityUsd).toBeCloseTo(1250851.26, 1);
  });
  it("sums accounts per mint, values with price, flags NFTs, never shows a partial wallet", async () => {
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (url.includes("coingecko")) return new Response(JSON.stringify({ data: [{ attributes: { address: MINT_A, symbol: "Bonk", price_usd: "2" } }] }), { status: 200 });
      const body = JSON.parse(String(init?.body));
      if (body.method === "getBalance") return new Response(JSON.stringify({ result: { value: 1_500_000_000 } }));
      const isT22 = body.params[1].programId.startsWith("Tokenz");
      const value = isT22 ? [acct(MINT_A, "50000", 5)] : [acct(MINT_A, "100000", 5), acct(MINT_B, "1", 0)];
      return new Response(JSON.stringify({ result: { value } }));
    }) as typeof fetch;
    const r = await readWallet(OWNER, { rpcUrl: "https://rpc.test", cg: { key: "k", fetcher, retryDelayMs: 0 }, fetcher });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.view.solBalance).toBe(1.5);
    expect(r.view.nfts).toBe(1);
    expect(r.view.holdings).toHaveLength(1);
    expect(r.view.holdings[0]).toMatchObject({ mint: MINT_A, amount: 1.5, valueUsd: 3, listed: true });

    const broken = (async () => new Response("x", { status: 500 })) as unknown as typeof fetch;
    expect(await readWallet(OWNER, { rpcUrl: "https://rpc.test", cg: { key: "k", fetcher: broken, retryDelayMs: 0 }, fetcher: broken })).toEqual({ ok: false, error: "RPC_UNAVAILABLE" });
  });
});

describe("case file", () => {
  it("every common promise normalises to an asserted, checkable claim", () => {
    for (const p of COMMON_PROMISES) {
      const c = promiseClaim(p);
      expect(c.modality).toBe("asserted");
      expect(c.proposition).toBeTruthy();
      expect(c.type).not.toBe("other");
    }
  });
  it("missing evidence never yields a definitive verdict (INV-02)", () => {
    const un = { state: "unavailable" as const, reason: "HTTP_500" };
    const e: EvidenceSet = { now: "2026-12-05T00:00:00Z", noPool: false, info: un, pool: un, liq: un, authority: un };
    expect(caseLines(e).every((l) => l.result.verdict === "cant_verify")).toBe(true);
  });
});
