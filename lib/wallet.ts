import { cgGet, nonneg, num, type CgOpts } from "./evidence/coingecko";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "./evidence/rpc";

/**
 * Read-only wallet holdings: SPL Token and Token-2022 accounts from Solana RPC (getTokenAccountsByOwner, jsonParsed),
 * priced with Coingecko's onchain multi-token endpoint (≤ 50 addresses per call). Nothing is signed; only the public
 * address is used.
 */
export interface Holding {
  mint: string; amount: number; decimals: number; program: "spl-token" | "token-2022";
  name: string | null; symbol: string | null; imageUrl: string | null;
  priceUsd: number | null; valueUsd: number | null; fdvUsd: number | null; liquidityUsd: number | null; volume24hUsd: number | null;
  listed: boolean;
}
export interface WalletView {
  address: string; readAt: string; solBalance: number | null;
  holdings: Holding[]; nfts: number; unpricedOverCap: number;
  sources: { path: string; httpStatus: number | null; fetchedAt: string }[];
}

/** Mints priced per wallet view (2 Coingecko calls). The rest are listed unpriced. */
export const PRICE_CAP = 100;

type Rpc = (method: string, params: unknown[]) => Promise<{ ok: true; result: unknown } | { ok: false; status: number | null }>;
export function rpcClient(url: string, fetcher: typeof fetch = fetch): Rpc {
  return async (method, params) => {
    try {
      const res = await fetcher(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(8000) });
      if (res.status !== 200) return { ok: false, status: res.status };
      const j = (await res.json()) as { result?: unknown; error?: unknown };
      return j.error || j.result === undefined ? { ok: false, status: 200 } : { ok: true, result: j.result };
    } catch { return { ok: false, status: null }; }
  };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});

/** Parses getTokenAccountsByOwner(jsonParsed). Accounts with zero balance are dropped; balances of one mint are summed. */
export function parseTokenAccounts(result: unknown, program: Holding["program"]): { mint: string; raw: bigint; decimals: number; program: Holding["program"] }[] | null {
  const v = obj(result).value;
  if (!Array.isArray(v)) return null;
  const out: { mint: string; raw: bigint; decimals: number; program: Holding["program"] }[] = [];
  for (const a of v) {
    const info = obj(obj(obj(obj(obj(a).account).data).parsed).info);
    const ta = obj(info.tokenAmount);
    const mint = typeof info.mint === "string" ? info.mint : null;
    const dec = typeof ta.decimals === "number" && Number.isInteger(ta.decimals) && ta.decimals >= 0 && ta.decimals <= 18 ? ta.decimals : null;
    if (!mint || dec === null || typeof ta.amount !== "string" || !/^\d+$/.test(ta.amount)) continue;
    const raw = BigInt(ta.amount);
    if (raw > 0n) out.push({ mint, raw, decimals: dec, program });
  }
  return out;
}

const toUi = (raw: bigint, decimals: number) => Number(raw) / 10 ** decimals;

/** Coingecko multi-token response → map by address. Missing addresses are simply absent (documented behaviour). */
export function parseMulti(body: unknown): Map<string, { name: string | null; symbol: string | null; imageUrl: string | null; priceUsd: number | null; fdvUsd: number | null; liquidityUsd: number | null; volume24hUsd: number | null }> {
  const m = new Map();
  const d = obj(body).data;
  if (!Array.isArray(d)) return m;
  for (const t of d) {
    const a = obj(obj(t).attributes);
    if (typeof a.address !== "string") continue;
    const s = (x: unknown) => (typeof x === "string" && x && x !== "unknown" ? x : null);
    m.set(a.address, {
      name: s(a.name), symbol: s(a.symbol), imageUrl: typeof a.image_url === "string" && /^https:\/\//.test(a.image_url) ? a.image_url : null,
      priceUsd: nonneg(a.price_usd), fdvUsd: nonneg(a.fdv_usd), liquidityUsd: nonneg(a.total_reserve_in_usd), volume24hUsd: nonneg(obj(a.volume_usd).h24),
    });
  }
  return m;
}

export async function readWallet(address: string, d: { rpcUrl: string; cg: CgOpts; fetcher?: typeof fetch; now?: () => Date }): Promise<{ ok: true; view: WalletView } | { ok: false; error: "RPC_UNAVAILABLE" }> {
  const rpc = rpcClient(d.rpcUrl, d.fetcher);
  const now = d.now ?? (() => new Date());
  const cfg = { encoding: "jsonParsed", commitment: "confirmed" };
  const [a, b, bal] = await Promise.all([
    rpc("getTokenAccountsByOwner", [address, { programId: TOKEN_PROGRAM }, cfg]),
    rpc("getTokenAccountsByOwner", [address, { programId: TOKEN_2022_PROGRAM }, cfg]),
    rpc("getBalance", [address, { commitment: "confirmed" }]),
  ]);
  const readAt = now().toISOString();
  const pa = a.ok ? parseTokenAccounts(a.result, "spl-token") : null;
  const pb = b.ok ? parseTokenAccounts(b.result, "token-2022") : null;
  if (!pa || !pb) return { ok: false, error: "RPC_UNAVAILABLE" }; // never show a partial wallet as complete
  const sources: WalletView["sources"] = [
    { path: `solana:getTokenAccountsByOwner(${address}, Token)`, httpStatus: 200, fetchedAt: readAt },
    { path: `solana:getTokenAccountsByOwner(${address}, Token-2022)`, httpStatus: 200, fetchedAt: readAt },
  ];

  const byMint = new Map<string, { raw: bigint; decimals: number; program: Holding["program"] }>();
  for (const x of [...pa, ...pb]) {
    const cur = byMint.get(x.mint);
    byMint.set(x.mint, cur ? { ...cur, raw: cur.raw + x.raw } : { raw: x.raw, decimals: x.decimals, program: x.program });
  }
  let nfts = 0;
  const fungible = [...byMint.entries()].filter(([, v]) => { const nft = v.decimals === 0 && v.raw === 1n; if (nft) nfts++; return !nft; });
  const priced = fungible.slice(0, PRICE_CAP);
  const market = new Map<string, ReturnType<typeof parseMulti> extends Map<string, infer V> ? V : never>();
  for (let i = 0; i < priced.length; i += 50) {
    const batch = priced.slice(i, i + 50).map(([m]) => m);
    const r = await cgGet(`/onchain/networks/solana/tokens/multi/${batch.join(",")}`, d.cg);
    sources.push({ path: `/onchain/networks/solana/tokens/multi/{${batch.length} addresses}`, httpStatus: r.status, fetchedAt: r.fetchedAt });
    if (r.status === 200) for (const [k, v] of parseMulti(r.body)) market.set(k, v);
  }
  const holdings: Holding[] = fungible.map(([mint, v]) => {
    const amount = toUi(v.raw, v.decimals), mk = market.get(mint);
    const valueUsd = mk?.priceUsd != null ? amount * mk.priceUsd : null;
    return {
      mint, amount, decimals: v.decimals, program: v.program,
      name: mk?.name ?? null, symbol: mk?.symbol ?? null, imageUrl: mk?.imageUrl ?? null,
      priceUsd: mk?.priceUsd ?? null, valueUsd, fdvUsd: mk?.fdvUsd ?? null, liquidityUsd: mk?.liquidityUsd ?? null, volume24hUsd: mk?.volume24hUsd ?? null,
      listed: Boolean(mk),
    };
  }).sort((x, y) => (y.valueUsd ?? -1) - (x.valueUsd ?? -1) || Number(y.listed) - Number(x.listed));
  const sol = bal.ok ? num(obj(bal.result).value) : null;
  return { ok: true, view: { address, readAt, solBalance: sol === null ? null : sol / 1e9, holdings, nfts, unpricedOverCap: Math.max(0, fungible.length - PRICE_CAP), sources } };
}
