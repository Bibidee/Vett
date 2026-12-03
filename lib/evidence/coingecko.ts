import type { AuthorityData, InfoData, LiqData, LiqEvent, PoolData, Slot } from "../types";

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

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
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
  return {
    developerAddress: str(a.developer_address),
    developerHoldingPct: num(a.developer_holding_percentage),
    holdersCount: num(holders.count),
    top10Pct: num(obj(holders.distribution_percentage).top_10),
    holdersUpdatedAt: str(holders.last_updated),
  };
}

export interface PoolListItem { address: string; dex: string | null; reserveUsd: number; baseToken: string | null; quoteToken: string | null }
const stripNet = (id: unknown) => (typeof id === "string" ? id.replace(/^solana_/, "") : null);

export function parsePools(body: unknown): PoolListItem[] | null {
  const d = obj(body).data;
  if (!Array.isArray(d)) return null;
  return d.map((p) => {
    const o = obj(p); const a = obj(o.attributes); const rel = obj(o.relationships);
    return {
      address: String(a.address ?? ""),
      dex: str(obj(obj(rel.dex).data).id),
      reserveUsd: num(a.reserve_in_usd) ?? 0,
      baseToken: stripNet(obj(obj(rel.base_token).data).id),
      quoteToken: stripNet(obj(obj(rel.quote_token).data).id),
    };
  }).filter((p) => p.address);
}

export function parsePool(body: unknown): PoolData | null {
  const o = obj(obj(body).data);
  const a = obj(o.attributes);
  if (!Object.keys(a).length) return null;
  return { lockedLiquidityPct: num(a.locked_liquidity_percentage), reserveUsd: num(a.reserve_in_usd), dex: str(obj(obj(obj(o.relationships).dex).data).id) };
}

export function parseLiq(body: unknown): LiqData | null {
  const d = obj(body).data;
  if (!Array.isArray(d)) return null;
  const events: LiqEvent[] = [];
  for (const e of d) {
    const a = obj(obj(e).attributes);
    const kind = a.kind === "remove" || a.kind === "add" ? a.kind : null;
    const usd = num(a.volume_in_usd);
    if (kind && usd !== null) events.push({ kind, volumeUsd: usd, at: String(a.block_timestamp ?? "") });
  }
  return { events };
}

export const E = {
  info: (t: string) => `/onchain/networks/${NET}/tokens/${t}/info`,
  pools: (t: string) => `/onchain/networks/${NET}/tokens/${t}/pools`,
  pool: (p: string) => `/onchain/networks/${NET}/pools/${p}`,
  liq: (p: string) => `/onchain/networks/${NET}/pools/${p}/liquidity_events?kind=remove&per_page=50`,
  topHolders: (t: string) => `/onchain/networks/${NET}/tokens/${t}/top_holders?holders=10`,
};

export { slot };
export type { AuthorityData };
