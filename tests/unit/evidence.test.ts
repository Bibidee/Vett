import { describe, expect, it } from "vitest";
import { count, iso, num, parseInfo, parseLiq, parsePool, pct } from "@/lib/evidence/coingecko";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM, authState, parseMintAccount } from "@/lib/evidence/rpc";
import { collectEvidence, LIQ_PAGE_CAP } from "@/lib/evidence";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const KEY = "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p";

describe("strict numeric parsing (A-12)", () => {
  it("rejects booleans, empty, hex, NaN; keeps a valid 0", () => {
    expect(num(true)).toBeNull(); expect(num("")).toBeNull(); expect(num("0x10")).toBeNull(); expect(num("NaN")).toBeNull(); expect(num(Infinity)).toBeNull();
    expect(num("0")).toBe(0); expect(num(0)).toBe(0); expect(num("12.5")).toBe(12.5);
  });
  it("percentages in [0,100], counts non-negative integers", () => {
    expect(pct("101")).toBeNull(); expect(pct("-1")).toBeNull(); expect(pct("100")).toBe(100);
    expect(count("-5")).toBeNull(); expect(count("1.5")).toBeNull(); expect(count("19901")).toBe(19901);
  });
  it("timestamps: invalid, future and absurd past rejected", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    expect(iso("not a date", now)).toBeNull(); expect(iso("2026-12-05T00:00:00Z", now)).toBeNull(); expect(iso("1970-01-01T00:00:00Z", now)).toBeNull();
    expect(iso("2026-12-04T11:00:00Z", now)).toBe("2026-12-04T11:00:00.000Z");
  });
});

describe("schema drift in Coingecko responses", () => {
  it("token info: malformed fields become null, not wrong values", () => {
    const i = parseInfo({ data: { attributes: { developer_address: "not-an-address", developer_holding_percentage: true, holders: { count: "-3", distribution_percentage: { top_10: "140" }, last_updated: "yesterday" } } } });
    expect(i).toMatchObject({ developerAddress: null, developerHoldingPct: null, holdersCount: null, top10Pct: null, holdersUpdatedAt: null });
  });
  it("pool: base token must be the requested mint (A-13)", () => {
    const body = (base: string) => ({ data: { attributes: { locked_liquidity_percentage: "100", reserve_in_usd: "5000" }, relationships: { base_token: { data: { id: `solana_${base}` } } } } });
    expect(parsePool(body(MINT), MINT)?.lockedLiquidityPct).toBe(100);
    expect(parsePool(body(KEY), MINT)).toBeNull();
  });
  it("liquidity events: a malformed event invalidates the page; cursor is read", () => {
    expect(parseLiq({ data: [{ attributes: { kind: "remove", volume_in_usd: "10", block_timestamp: "2026-11-01T00:00:00Z" } }], meta: { next_cursor: "abc" } })).toMatchObject({ nextCursor: "abc" });
    expect(parseLiq({ data: [{ attributes: { kind: "remove", volume_in_usd: "ten", block_timestamp: "2026-11-01T00:00:00Z" } }] })).toBeNull();
    expect(parseLiq({ data: [] })).toEqual({ events: [], nextCursor: null });
  });
});

describe("Solana mint account parsing (A-10)", () => {
  const acct = (owner: string, info: Record<string, unknown>, type = "mint") => ({ owner, data: { parsed: { type, info } } });
  it("explicit null → revoked; valid key → set; absent / malformed → unknown", () => {
    expect(authState({ mintAuthority: null }, "mintAuthority")).toEqual({ state: "null" });
    expect(authState({ mintAuthority: KEY }, "mintAuthority")).toEqual({ state: "set", key: KEY });
    expect(authState({}, "mintAuthority").state).toBe("unknown");
    expect(authState({ mintAuthority: 42 }, "mintAuthority").state).toBe("unknown");
    expect(authState({ mintAuthority: "xyz" }, "mintAuthority").state).toBe("unknown");
  });
  it("owner must be SPL Token or Token-2022; type must be mint", () => {
    expect(parseMintAccount(acct("11111111111111111111111111111111", { mintAuthority: null, freezeAuthority: null }))).toEqual({ ok: false, reason: "NOT_A_MINT" });
    expect(parseMintAccount(acct(TOKEN_PROGRAM, { mintAuthority: null }, "account"))).toEqual({ ok: false, reason: "NOT_A_MINT" });
    expect(parseMintAccount(null)).toEqual({ ok: false, reason: "NOT_A_MINT" });
  });
  it("Token-2022 extensions are recorded", () => {
    const r = parseMintAccount(acct(TOKEN_2022_PROGRAM, { mintAuthority: null, freezeAuthority: null, extensions: [{ extension: "permanentDelegate" }] }));
    expect(r.ok && r.data.program).toBe("token-2022"); expect(r.ok && r.data.extensions).toEqual(["permanentDelegate"]);
  });
});

describe("collector: pagination completeness and pool selection (A-11)", () => {
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  function upstream(removalPages: number, infinite = false): typeof fetch {
    return (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("rpc.test")) return json({ result: { value: { owner: TOKEN_PROGRAM, data: { parsed: { type: "mint", info: { mintAuthority: null, freezeAuthority: null } } } } } });
      if (u.endsWith("/info")) return json({ data: { attributes: { holders: { count: 10 } } } });
      if (u.endsWith(`/tokens/${MINT}/pools`)) return json({ data: [
        { attributes: { address: "POOL", reserve_in_usd: "9000" }, relationships: { dex: { data: { id: "pumpswap" } }, base_token: { data: { id: `solana_${MINT}` } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } } } },
        { attributes: { address: "POOL2", reserve_in_usd: "1000" }, relationships: { dex: { data: { id: "raydium" } }, base_token: { data: { id: `solana_${MINT}` } }, quote_token: { data: { id: "solana_x" } } } },
      ] });
      if (u.includes("/liquidity_events")) {
        const page = u.includes("cursor=") ? Number(new URL(u).searchParams.get("cursor")) : 0;
        return json({ data: [{ attributes: { kind: "remove", volume_in_usd: "1", block_timestamp: "2026-11-01T00:00:00Z" } }], meta: { next_cursor: infinite || page + 1 < removalPages ? String(page + 1) : null } });
      }
      if (u.includes("/ohlcv/")) return json({ data: { attributes: { ohlcv_list: [] } } });
      if (u.includes("/pools/POOL")) return json({ data: { attributes: { locked_liquidity_percentage: "100", reserve_in_usd: "9000" }, relationships: { base_token: { data: { id: `solana_${MINT}` } } } } });
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;
  }
  const run = (f: typeof fetch) => collectEvidence(MINT, { cg: { key: "k", fetcher: f, retryDelayMs: 1 }, rpcUrl: "https://rpc.test", fetcher: f });
  it("follows cursors to the end → complete", async () => {
    const r = await run(upstream(3));
    expect(r.evidence.liq.state === "ok" && r.evidence.liq.data).toMatchObject({ complete: true, pages: 3 });
    expect(r.evidence.liq.state === "ok" && r.evidence.liq.data.events.length).toBe(3);
  });
  it("stops at the page cap → incomplete", async () => {
    const r = await run(upstream(0, true));
    expect(r.evidence.liq.state === "ok" && r.evidence.liq.data).toMatchObject({ complete: false, pages: LIQ_PAGE_CAP });
  });
  it("records the main pool's share of listed liquidity", async () => {
    const r = await run(upstream(1));
    expect(r.evidence.pool.state === "ok" && r.evidence.pool.data.mainPoolShare).toBeCloseTo(0.9);
  });
});
