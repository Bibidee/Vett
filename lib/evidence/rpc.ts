import type { AuthorityData, Slot } from "../types";

/** Solana RPC getAccountInfo(jsonParsed): authoritative mint / freeze authority (S1). */
export async function fetchAuthority(mint: string, rpcUrl: string, fetcher: typeof fetch = fetch, now = () => new Date()): Promise<Slot<AuthorityData>> {
  const path = `solana:getAccountInfo(${mint})`;
  const fetchedAt = now().toISOString();
  try {
    const res = await fetcher(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed" }] }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.status !== 200) return { state: "unavailable", reason: `HTTP_${res.status}`, path, httpStatus: res.status, fetchedAt };
    const j = (await res.json()) as { result?: { value?: { data?: { parsed?: { type?: string; info?: Record<string, unknown> } } } | null }; error?: unknown };
    if (j.error) return { state: "unavailable", reason: "RPC_ERROR", path, httpStatus: 200, fetchedAt };
    const parsed = j.result?.value?.data?.parsed;
    if (!parsed || parsed.type !== "mint" || !parsed.info) return { state: "unavailable", reason: "NOT_A_MINT", path, httpStatus: 200, fetchedAt };
    const g = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
    return { state: "ok", data: { mint: g(parsed.info.mintAuthority), freeze: g(parsed.info.freezeAuthority) }, path, httpStatus: 200, fetchedAt };
  } catch (e) {
    return { state: "unavailable", reason: `FETCH_${e instanceof Error ? e.name : "ERROR"}`, path, fetchedAt };
  }
}
