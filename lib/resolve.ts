import "server-only";
import { env } from "./env";
import { E, cgGet } from "./evidence/coingecko";
import { fetchAuthority } from "./evidence/rpc";
import { isSolanaKey, parseInput, type ParsedInput } from "./input";

/**
 * Turns a pasted address (or the addresses inside a pasted link) into the token to check. Links from Axiom, Pump.fun,
 * Dexscreener, GMGN, Birdeye, Solscan, Fomo and others carry either the token's mint or a pool / pair address; only the
 * addresses are read from the link, the site is never fetched. A pool address is resolved to its base token with
 * Coingecko; a mint stays itself. Several addresses that resolve to the same token are one token, not an ambiguity.
 */
export type Resolved = { token: string; via: "mint" | "pool"; from: string };
const MAX_CANDIDATES = 4;

export async function toToken(addr: string, fetcher?: typeof fetch): Promise<Resolved | null> {
  const auth = await fetchAuthority(addr, env.dataRpcUrl, fetcher);
  if (auth.state === "ok") return { token: addr, via: "mint", from: addr };
  if (auth.reason !== "NOT_A_MINT") return { token: addr, via: "mint", from: addr }; // RPC trouble: let the check itself report it
  const r = await cgGet(E.pool(addr), { key: env.cgKey, timeoutMs: 5000, fetcher });
  const rel = (r.body as { data?: { relationships?: { base_token?: { data?: { id?: unknown } } } } } | null)?.data?.relationships?.base_token?.data?.id;
  const token = typeof rel === "string" ? rel.replace(/^solana_/, "") : null;
  return r.status === 200 && token && isSolanaKey(token) ? { token, via: "pool", from: addr } : null;
}

/** One token from several addresses (mints and/or pool addresses), or why not. Used where there is no promotion text. */
export async function resolveAddresses(addrs: string[], fetcher?: typeof fetch): Promise<{ ok: true; token: string } | { ok: false; error: "NOT_A_TOKEN" } | { ok: false; error: "AMBIGUOUS_TOKEN"; candidates: string[] }> {
  const res = (await Promise.all(addrs.slice(0, MAX_CANDIDATES).map((a) => toToken(a, fetcher)))).filter((x): x is Resolved => x !== null);
  const distinct = [...new Set(res.map((x) => x.token))];
  if (distinct.length === 0) return { ok: false, error: "NOT_A_TOKEN" };
  return distinct.length > 1 ? { ok: false, error: "AMBIGUOUS_TOKEN", candidates: distinct } : { ok: true, token: distinct[0] };
}

export type ResolvedInput = ParsedInput | { ok: false; error: "NOT_A_TOKEN" };

/** parseInput, then resolve pool addresses and merge addresses that point at one token. */
export async function parseAndResolve(raw: unknown, fetcher?: typeof fetch): Promise<ResolvedInput & { resolvedFrom?: string }> {
  const p = parseInput(raw);
  if (!p.ok && p.error !== "AMBIGUOUS_TOKEN") return p;
  const candidates = p.ok ? [p.token] : p.candidates.slice(0, MAX_CANDIDATES);
  const res = await Promise.all(candidates.map((a) => toToken(a, fetcher)));
  if (res.some((x) => x === null) && candidates.length === 1) return { ok: false, error: "NOT_A_TOKEN" };
  const found = res.filter((x): x is Resolved => x !== null);
  const distinct = [...new Set(found.map((x) => x.token))];
  if (distinct.length === 0) return { ok: false, error: "NOT_A_TOKEN" };
  if (distinct.length > 1) return { ok: false, error: "AMBIGUOUS_TOKEN", candidates: distinct };
  const token = distinct[0];
  const body = raw as { text?: string; visibility?: "public" | "unlisted" };
  const resolvedFrom = found.find((x) => x.via === "pool")?.from;
  if (p.ok) return { ...p, token, resolvedFrom };
  // Several addresses, one token: re-run the plain parser with the resolved token as the explicit, confirmed choice.
  const again = parseInput({ ...(raw as object), tokenAddress: token, confirmToken: true, text: body.text });
  return again.ok ? { ...again, resolvedFrom } : again;
}
