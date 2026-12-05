import type { AuthorityData, ChartData, InfoData, LiqData, LiqEvent, MarketData, PoolData, Slot } from "../types";

const BASE = "https://pro-api.coingecko.com/api/v3";
export const NET = "solana";
/** DEX ids for which E6 (liquidity events) is documented. Everything else returns 400. */
export const LIQ_EVENT_DEXES = new Set(["pumpswap", "meteora-damm-v2"]);

export type Fetcher = typeof fetch;
export interface CgOpts { key: string; fetcher?: Fetcher; timeoutMs?: number; retryDelayMs?: number; now?: () => Date }

export interface CgResponse { status: number; body: unknown; path: string; fetchedAt: string; error?: string }

/** Server-side only. The key goes in a header, never in a URL or log (INV-06). */
export async function cgGet(path: string, o: CgOpts): Promise<CgResponse> {
  const f = o.fetcher ?? fetch;
  const attempt = async (): Promise<CgResponse> => {
    const fetchedAt = (o.now?.() ?? new Date()).toISOString();
    try {
      const res = await f(`${BASE}${path}`, {
        headers: { "x-cg-pro-api-key": o.key, accept: "application/json" },
        signal: AbortSignal.timeout(o.timeoutMs ?? 5000),
      });
      let body: unknown = null;
      try { body = await res.json(); } catch { /* non-JSON body */ }
      return { status: res.status, body, path, fetchedAt };
    } catch (e) {
      return { status: 0, body: null, path, fetchedAt, error: e instanceof Error ? e.name : "FETCH_ERROR" };
    }
  };
  let r = await attempt();
  if (r.status === 429 || r.status >= 500 || r.status === 0) {
    await new Promise((res) => setTimeout(res, o.retryDelayMs ?? 1500));
    r = await attempt();
  }
  return r;
}

/**
 * Strict numeric parsing (A-12): numbers or plain decimal strings only. Booleans, empty strings, hex, NaN and
 * infinities are unavailable, not zero; a genuine 0 stays 0.
 */
export const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
export const pct = (v: unknown): number | null => { const n = num(v); return n !== null && n >= 0 && n <= 100 ? n : null; };
export const count = (v: unknown): number | null => { const n = num(v); return n !== null && n >= 0 && Number.isInteger(n) ? n : null; };
export const nonneg = (v: unknown): number | null => { const n = num(v); return n !== null && n >= 0 ? n : null; };
/** Valid ISO timestamp, not more than 5 minutes in the future relative to `now`. */
export const iso = (v: unknown, now: Date = new Date()): string | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  if (Number.isNaN(t) || t > now.getTime() + 5 * 60_000 || t < Date.parse("2015-01-01T00:00:00Z")) return null;
  return new Date(t).toISOString();
};
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 && v !== "unknown" ? v : null);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});

function slot<T>(r: CgResponse, parse: (b: unknown) => T | null): Slot<T> {
  if (r.status !== 200) {
    return { state: "unavailable", reason: r.status === 0 ? `FETCH_${r.error ?? "ERROR"}` : `HTTP_${r.status}`, path: r.path, httpStatus: r.status, fetchedAt: r.fetchedAt };
  }
  const data = parse(r.body);
  if (data === null) return { state: "unavailable", reason: "BAD_SHAPE", path: r.path, httpStatus: 200, fetchedAt: r.fetchedAt };
  return { state: "ok", data, path: r.path, httpStatus: 200, fetchedAt: r.fetchedAt };
}

export function parseInfo(body: unknown): InfoData | null {
  const a = obj(obj(obj(body).data).attributes);
  if (!Object.keys(a).length) return null;
  const holders = obj(a.holders);
  const d = obj(holders.distribution_percentage);
  const distribution = Object.keys(d).length ? { top10: pct(d.top_10), d11_20: pct(d["11_20"]), d21_40: pct(d["21_40"]), rest: pct(d.rest) } : null;
  return {
    name: str(a.name), symbol: str(a.symbol), imageUrl: typeof a.image_url === "string" && /^https:\/\//.test(a.image_url) ? a.image_url : null, distribution,
    developerAddress: typeof a.developer_address === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.developer_address) ? a.developer_address : null,
    developerHoldingPct: pct(a.developer_holding_percentage),
    holdersCount: count(holders.count),
    top10Pct: pct(obj(holders.distribution_percentage).top_10),
    holdersUpdatedAt: iso(holders.last_updated),
    description: typeof a.description === "string" ? a.description.slice(0, 4000) : null,
  };
}

export interface PoolListItem { address: string; dex: string | null; reserveUsd: number; baseToken: string | null; quoteToken: string | null; createdAt: string | null }
const stripNet = (id: unknown) => (typeof id === "string" ? id.replace(/^solana_/, "") : null);

export function parsePools(body: unknown): PoolListItem[] | null {
  const d = obj(body).data;
  if (!Array.isArray(d)) return null;
  return d.map((p) => {
    const o = obj(p); const a = obj(o.attributes); const rel = obj(o.relationships);
    return {
      address: String(a.address ?? ""),
      dex: str(obj(obj(rel.dex).data).id),
      reserveUsd: nonneg(a.reserve_in_usd) ?? 0,
      baseToken: stripNet(obj(obj(rel.base_token).data).id),
      quoteToken: stripNet(obj(obj(rel.quote_token).data).id),
      createdAt: iso(a.pool_created_at),
    };
  }).filter((p) => p.address);
}

/**
 * Pool by address. When `mint` is given, the pool's base token must be that mint, otherwise the response is rejected
 * (A-13): evidence about another token's pool can never decide a claim.
 */
export function parsePool(body: unknown, mint?: string): PoolData | null {
  const o = obj(obj(body).data);
  const a = obj(o.attributes);
  if (!Object.keys(a).length) return null;
  const rel = obj(o.relationships);
  const base = stripNet(obj(obj(rel.base_token).data).id);
  if (mint && base !== null && base !== mint) return null;
  return {
    lockedLiquidityPct: pct(a.locked_liquidity_percentage), reserveUsd: nonneg(a.reserve_in_usd), dex: str(obj(obj(rel.dex).data).id),
    priceUsd: nonneg(a.base_token_price_usd), fdvUsd: nonneg(a.fdv_usd), marketCapUsd: nonneg(a.market_cap_usd),
    volume24hUsd: nonneg(obj(a.volume_usd).h24), priceChange24hPct: num(obj(a.price_change_percentage).h24),
    createdAt: iso(a.pool_created_at), poolAddress: typeof a.address === "string" ? a.address : null,
  };
}

/** One page of liquidity events. A malformed event makes the page unusable rather than silently shorter. */
export function parseLiq(body: unknown): (LiqData & { nextCursor: string | null }) | null {
  const d = obj(body).data;
  if (!Array.isArray(d)) return null;
  const events: LiqEvent[] = [];
  for (const e of d) {
    const a = obj(obj(e).attributes);
    const kind = a.kind === "remove" || a.kind === "add" ? a.kind : null;
    const usd = nonneg(a.volume_in_usd);
    const at = iso(a.block_timestamp);
    if (!kind || usd === null || !at) return null;
    events.push({ kind, volumeUsd: usd, at });
  }
  const nc = obj(obj(body).meta).next_cursor;
  return { events, nextCursor: typeof nc === "string" && nc ? nc : null };
}

export function parseOhlcv(body: unknown): ChartData | null {
  const l = obj(obj(obj(body).data).attributes).ohlcv_list;
  if (!Array.isArray(l)) return null;
  const rows = l.filter(Array.isArray).map((c) => ({ t: num(c[0]), hi: nonneg(c[2]), lo: nonneg(c[3]), close: num(c[4]) }));
  const candles = rows.filter((r): r is typeof r & { t: number; close: number } => r.t !== null && r.close !== null).map((r): [number, number] => [r.t, r.close]).sort((x, y) => x[0] - y[0]);
  // Window range over valid rows only; a malformed high/low leaves the range unknown rather than narrower.
  const complete = rows.length > 0 && rows.every((r) => r.hi !== null && r.lo !== null && r.t !== null);
  const highMax = complete ? Math.max(...rows.map((r) => r.hi as number)) : null;
  const lowMin = complete ? Math.min(...rows.map((r) => r.lo as number).filter((v) => v > 0).concat(Infinity)) : null;
  return { candles, timeframe: "4h", highMax, lowMin: lowMin !== null && Number.isFinite(lowMin) ? lowMin : null, fromTs: candles[0]?.[0] ?? null, toTs: candles.at(-1)?.[0] ?? null };
}

/**
 * Token-level market data from /tokens/multi/{address}. The response must contain this exact address. `launchpad_details`
 * is optional upstream; when present, `completed` must be a boolean or the whole block is treated as absent.
 */
export function parseMarket(body: unknown, mint: string): MarketData | null {
  const d = obj(body).data;
  if (!Array.isArray(d)) return null;
  const t = d.map(obj).find((x) => obj(x.attributes).address === mint);
  if (!t) return null;
  const a = obj(t.attributes);
  const lp = obj(a.launchpad_details);
  const launchpad = typeof lp.completed === "boolean"
    ? { completed: lp.completed, graduationPct: nonneg(lp.graduation_percentage), completedAt: iso(lp.completed_at), destinationPool: typeof lp.migrated_destination_pool_address === "string" ? lp.migrated_destination_pool_address : null }
    : null;
  return { priceUsd: nonneg(a.price_usd), marketCapUsd: nonneg(a.market_cap_usd), fdvUsd: nonneg(a.fdv_usd), launchpad };
}

export const E = {
  multi: (t: string) => `/onchain/networks/${NET}/tokens/multi/${t}`,
  info: (t: string) => `/onchain/networks/${NET}/tokens/${t}/info`,
  pools: (t: string) => `/onchain/networks/${NET}/tokens/${t}/pools`,
  pool: (p: string) => `/onchain/networks/${NET}/pools/${p}`,
  liq: (p: string, cursor?: string) => `/onchain/networks/${NET}/pools/${p}/liquidity_events?kind=remove&per_page=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
  ohlcv: (p: string) => `/onchain/networks/${NET}/pools/${p}/ohlcv/hour?aggregate=4&limit=42&currency=usd`,
  topHolders: (t: string) => `/onchain/networks/${NET}/tokens/${t}/top_holders?holders=10`,
};

export { slot };
export type { AuthorityData };
