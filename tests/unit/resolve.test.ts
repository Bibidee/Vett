import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseAndResolve, toToken } from "@/lib/resolve";
import { parseInput } from "@/lib/input";

const MINT = "BrxRVyUPcUwiJ7QJUMmZJYMkSe8Evdq2wD8XuiGPpump";
const POOL = "AYddYQTLAxbn5wW6EhNNCVDTcan7Tcecb9xqJVUgyGw9";
const OTHER_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

/** RPC + Coingecko stand-in: MINT and OTHER_MINT are mints; POOL is a pool account whose base token is MINT. */
const fetcher = (async (url: string, init?: RequestInit) => {
  if (String(url).includes("coingecko")) {
    return String(url).includes(`/pools/${POOL}`)
      ? new Response(JSON.stringify({ data: { relationships: { base_token: { data: { id: `solana_${MINT}` } } } } }), { status: 200 })
      : new Response("{}", { status: 404 });
  }
  const addr = JSON.parse(String(init?.body)).params[0];
  const mint = addr === MINT || addr === OTHER_MINT;
  const value = mint
    ? { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { program: "spl-token", parsed: { type: "mint", info: { mintAuthority: null, freezeAuthority: null } } } }
    : addr === POOL ? { owner: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", data: ["", "base64"] } : null;
  return new Response(JSON.stringify({ result: { value } }), { status: 200 });
}) as typeof fetch;
const TXT = "Bidding this one, market cap is $1M and it graduated, fair launch";

describe("links and pool addresses", () => {
  it("a mint stays itself; a pool resolves to its base token", async () => {
    expect(await toToken(MINT, fetcher)).toMatchObject({ token: MINT, via: "mint" });
    expect(await toToken(POOL, fetcher)).toMatchObject({ token: MINT, via: "pool", from: POOL });
    expect(await toToken(OTHER_MINT.replace("D", "E"), fetcher)).toBeNull(); // not a real account, no pool either
  });
  it("an Axiom/Dexscreener-style link holding a pool address checks the pool's token", async () => {
    const r = await parseAndResolve({ text: `${TXT} https://axiom.trade/meme/${POOL}` }, fetcher);
    expect(r).toMatchObject({ ok: true, token: MINT, resolvedFrom: POOL });
  });
  it("a Pump.fun link plus a pool link for the same token is one token, not an ambiguity", async () => {
    const text = `${TXT} https://pump.fun/coin/${MINT} https://dexscreener.com/solana/${POOL}`;
    expect(parseInput({ text }).ok).toBe(false); // the plain parser sees two addresses
    expect(await parseAndResolve({ text }, fetcher)).toMatchObject({ ok: true, token: MINT });
  });
  it("two different tokens stay ambiguous", async () => {
    const r = await parseAndResolve({ text: `${TXT} ${MINT} ${OTHER_MINT}` }, fetcher);
    expect(r).toMatchObject({ ok: false, error: "AMBIGUOUS_TOKEN", candidates: [MINT, OTHER_MINT] });
  });
  it("a link pasted in the address field gives its address; an unknown account is NOT_A_TOKEN", async () => {
    expect(await parseAndResolve({ text: TXT, tokenAddress: `https://gmgn.ai/sol/token/abc123_${MINT}?ref=x` }, fetcher)).toMatchObject({ ok: true, token: MINT });
    const nope = "11111111111111111111111111111112";
    expect(await parseAndResolve({ text: TXT, tokenAddress: nope }, fetcher)).toEqual({ ok: false, error: "NOT_A_TOKEN" });
    expect(await parseAndResolve({ text: TXT, tokenAddress: "https://example.com/nothing-here" }, fetcher)).toMatchObject({ ok: false, error: "INVALID_ADDRESS" });
  });
});

import { dexName, venueLine } from "@/lib/present";
describe("platform label", () => {
  it("names launchpads and states graduation without inventing anything", () => {
    expect(dexName("pump-fun")).toBe("Pump.fun");
    expect(dexName("some-new-dex")).toBe("some-new-dex");
    expect(venueLine({ launchedOn: "pump-fun", tradesOn: "pumpswap", graduated: true, graduatedAt: "2026-12-05T07:16:37.000Z" })).toBe("Launched on Pump.fun · trades on PumpSwap · graduated 2026-12-05");
    expect(venueLine({ launchedOn: "raydium", tradesOn: "raydium", graduated: null, graduatedAt: null })).toBe("Trades on Raydium");
    expect(venueLine({ launchedOn: "pump-fun", tradesOn: "pump-fun", graduated: false, graduatedAt: null })).toBe("Trades on Pump.fun · still on its bonding curve");
    expect(venueLine(undefined)).toBeNull();
  });
});
