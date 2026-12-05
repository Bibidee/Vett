import type { EvidenceSet, LiqData, Slot } from "../types";
import { E, LIQ_EVENT_DEXES, cgGet, parseInfo, parseLiq, parseMarket, parseOhlcv, parsePool, parsePools, slot, type CgOpts } from "./coingecko";
import { fetchAuthority } from "./rpc";

export class UnsupportedToken extends Error { constructor() { super("UNSUPPORTED_TOKEN"); } }
const QUOTES = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);
export const isQuoteToken = (t: string) => QUOTES.has(t);

/** Removal pages followed per check (50 events each). Beyond this the history is marked incomplete (A-11). */
export const LIQ_PAGE_CAP = 4;

export interface EvidenceDeps { cg: CgOpts; rpcUrl: string; fetcher?: typeof fetch }

/** Follows `next_cursor` up to LIQ_PAGE_CAP pages. `complete` is true only if the last page had no cursor. */
async function fetchRemovals(pool: string, cg: CgOpts): Promise<Slot<LiqData>> {
  const events: LiqData["events"] = [];
  let cursor: string | undefined, first: Awaited<ReturnType<typeof cgGet>> | null = null, pages = 0;
  for (; pages < LIQ_PAGE_CAP; ) {
    const r = await cgGet(E.liq(pool, cursor), cg);
    first ??= r;
    const s = slot(r, parseLiq);
    if (s.state !== "ok") return pages === 0 ? (s as Slot<LiqData>) : { state: "ok", data: { events, complete: false, pages }, path: first.path, httpStatus: 200, fetchedAt: first.fetchedAt };
    pages++;
    events.push(...s.data.events);
    if (!s.data.nextCursor) return { state: "ok", data: { events, complete: true, pages }, path: first.path, httpStatus: 200, fetchedAt: first.fetchedAt };
    cursor = s.data.nextCursor;
  }
  return { state: "ok", data: { events, complete: false, pages }, path: first!.path, httpStatus: 200, fetchedAt: first!.fetchedAt };
}

/**
 * Evidence for one mint. E1 (info) + E2 (pools) + S1 (authority) in parallel; then E3 (main pool, identity-checked),
 * E6 (removals, supported DEXes only, paginated) and the optional OHLCV context. Evidence calls and context calls are
 * separate: a chart failure never affects a verdict. `now` is taken after the last evidence read (A-24).
 */
export async function collectEvidence(token: string, d: EvidenceDeps): Promise<{ evidence: EvidenceSet; pool: string | null; dex: string | null }> {
  if (isQuoteToken(token)) throw new UnsupportedToken();
  const nowFn = d.cg.now ?? (() => new Date());
  const cg = { ...d.cg, fetcher: d.cg.fetcher ?? d.fetcher };
  const [infoR, poolsR, marketR, authority] = await Promise.all([
    cgGet(E.info(token), cg),
    cgGet(E.pools(token), cg),
    cgGet(E.multi(token), cg),
    fetchAuthority(token, d.rpcUrl, d.fetcher, nowFn),
  ]);
  const info = slot(infoR, parseInfo);
  const market = slot(marketR, (b) => parseMarket(b, token));
  const poolsSlot = slot(poolsR, parsePools);

  if (poolsSlot.state !== "ok") {
    const un = { state: "unavailable" as const, reason: "POOLS_UNAVAILABLE", path: poolsR.path, httpStatus: poolsR.status };
    return { evidence: { now: nowFn().toISOString(), info, authority, market, noPool: false, pool: un, liq: un }, pool: null, dex: null };
  }
  const mine = poolsSlot.data.filter((p) => p.baseToken === token || p.quoteToken === token);
  const main = [...mine].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
  if (!main) {
    const un = { state: "unavailable" as const, reason: "NO_POOL" };
    return { evidence: { now: nowFn().toISOString(), info, authority, market, noPool: true, pool: un, liq: un }, pool: null, dex: null };
  }
  if (main.baseToken !== token) throw new UnsupportedToken(); // token is the quote side of its main pool
  const total = mine.reduce((s, p) => s + p.reserveUsd, 0);
  const datedPools = mine.filter((p) => p.createdAt !== null).sort((a, b) => (a.createdAt as string).localeCompare(b.createdAt as string));
  const dated = datedPools.map((p) => p.createdAt as string);
  const listing = { state: "ok" as const, data: { pools: mine.length, complete: poolsSlot.data.length < 20, earliestCreatedAt: dated[0] ?? null, earliestDex: datedPools[0]?.dex ?? null }, path: poolsR.path, httpStatus: 200, fetchedAt: poolsR.fetchedAt };
  const share = total > 0 ? main.reserveUsd / total : null;

  const [poolR, liq, chartR] = await Promise.all([
    cgGet(E.pool(main.address), cg),
    main.dex && LIQ_EVENT_DEXES.has(main.dex) ? fetchRemovals(main.address, cg) : Promise.resolve({ state: "skipped" as const }),
    cgGet(E.ohlcv(main.address), cg),
  ]);
  const poolSlot = slot(poolR, (b) => parsePool(b, token));
  // Coingecko returns up to 20 pools per page: a full page means more pools may exist (scope unknown).
  const listedComplete = poolsSlot.data.length < 20;
  const pool = poolSlot.state === "ok" ? { ...poolSlot, data: { ...poolSlot.data, mainPoolShare: share, listedPools: mine.length, listedComplete, listedReserveUsd: total } }
    : poolR.status === 200 ? { ...poolSlot, reason: "POOL_IDENTITY_MISMATCH_OR_BAD_SHAPE" } : poolSlot;
  return {
    evidence: { now: nowFn().toISOString(), info, authority, market, listing, noPool: false, pool, liq, chart: slot(chartR, parseOhlcv) },
    pool: main.address,
    dex: main.dex,
  };
}
