import type { EvidenceSet } from "../types";
import { E, LIQ_EVENT_DEXES, cgGet, parseInfo, parseLiq, parseOhlcv, parsePool, parsePools, slot, type CgOpts } from "./coingecko";
import { fetchAuthority } from "./rpc";

export class UnsupportedToken extends Error { constructor() { super("UNSUPPORTED_TOKEN"); } }
const QUOTES = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);
export const isQuoteToken = (t: string) => QUOTES.has(t);

export interface EvidenceDeps { cg: CgOpts; rpcUrl: string; fetcher?: typeof fetch }

/** E1 + E2 + S1 in parallel; then E3 (+E6 if the DEX supports it). <= 5 CoinGecko calls per check. */
export async function collectEvidence(token: string, d: EvidenceDeps): Promise<{ evidence: EvidenceSet; pool: string | null; dex: string | null }> {
  if (isQuoteToken(token)) throw new UnsupportedToken();
  const nowFn = d.cg.now ?? (() => new Date());
  const cg = { ...d.cg, fetcher: d.cg.fetcher ?? d.fetcher };
  const [infoR, poolsR, authority] = await Promise.all([
    cgGet(E.info(token), cg),
    cgGet(E.pools(token), cg),
    fetchAuthority(token, d.rpcUrl, d.fetcher, nowFn),
  ]);
  const info = slot(infoR, parseInfo);
  const poolsSlot = slot(poolsR, parsePools);
  const base: Omit<EvidenceSet, "pool" | "liq" | "noPool"> = { now: nowFn().toISOString(), info, authority };

  if (poolsSlot.state !== "ok") {
    const un = { state: "unavailable" as const, reason: "POOLS_UNAVAILABLE", path: poolsR.path, httpStatus: poolsR.status };
    return { evidence: { ...base, noPool: false, pool: un, liq: un }, pool: null, dex: null };
  }
  const main = [...poolsSlot.data].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
  if (!main) {
    const un = { state: "unavailable" as const, reason: "NO_POOL" };
    return { evidence: { ...base, noPool: true, pool: un, liq: un }, pool: null, dex: null };
  }
  if (main.quoteToken === token) throw new UnsupportedToken(); // token is the quote side of its main pool
  // Pool, liquidity events (supported DEXes only) and 7-day price context in parallel: at most 5 Coingecko calls per check.
  const [poolR, liqR, chartR] = await Promise.all([
    cgGet(E.pool(main.address), cg),
    main.dex && LIQ_EVENT_DEXES.has(main.dex) ? cgGet(E.liq(main.address), cg) : Promise.resolve(null),
    cgGet(E.ohlcv(main.address), cg),
  ]);
  return {
    evidence: { ...base, noPool: false, pool: slot(poolR, parsePool), liq: liqR ? slot(liqR, parseLiq) : { state: "skipped" }, chart: slot(chartR, parseOhlcv) },
    pool: main.address,
    dex: main.dex,
  };
}
