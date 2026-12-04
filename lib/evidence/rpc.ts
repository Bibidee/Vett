import { PublicKey } from "@solana/web3.js";
import type { AuthState, AuthorityData, Slot } from "../types";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const isPubkey = (v: string) => { try { return new PublicKey(v).toBase58() === v; } catch { return false; } };

/** Explicit null → revoked; valid pubkey string → set; anything else (absent, wrong type, malformed) → unknown (A-10). */
export function authState(info: Record<string, unknown>, field: "mintAuthority" | "freezeAuthority"): AuthState {
  if (!Object.prototype.hasOwnProperty.call(info, field)) return { state: "unknown", why: "field absent" };
  const v = info[field];
  if (v === null) return { state: "null" };
  if (typeof v === "string" && isPubkey(v)) return { state: "set", key: v };
  return { state: "unknown", why: "malformed value" };
}

type RpcValue = { owner?: unknown; data?: { program?: unknown; parsed?: { type?: unknown; info?: Record<string, unknown> } } } | null;

/** Parses a getAccountInfo(jsonParsed) result into authority evidence, validating owner program and account type. */
export function parseMintAccount(value: RpcValue): { ok: true; data: AuthorityData } | { ok: false; reason: string } {
  if (!value) return { ok: false, reason: "NOT_A_MINT" };
  const owner = typeof value.owner === "string" ? value.owner : null;
  if (owner !== TOKEN_PROGRAM && owner !== TOKEN_2022_PROGRAM) return { ok: false, reason: "NOT_A_MINT" };
  const parsed = value.data?.parsed;
  if (!parsed || parsed.type !== "mint" || !parsed.info || typeof parsed.info !== "object") return { ok: false, reason: "NOT_A_MINT" };
  const mintState = authState(parsed.info, "mintAuthority");
  const freezeState = authState(parsed.info, "freezeAuthority");
  const ext = Array.isArray(parsed.info.extensions) ? (parsed.info.extensions as { extension?: unknown }[]).map((e) => String(e?.extension ?? "unknown")) : [];
  return { ok: true, data: {
    mint: mintState.state === "set" ? mintState.key : mintState.state === "null" ? null : (undefined as unknown as null),
    freeze: freezeState.state === "set" ? freezeState.key : freezeState.state === "null" ? null : (undefined as unknown as null),
    mintState, freezeState, program: owner === TOKEN_2022_PROGRAM ? "token-2022" : "spl-token", extensions: ext,
  } };
}

/** Solana RPC getAccountInfo(jsonParsed, finalized): authoritative mint / freeze authority (S1). Always mainnet data RPC. */
export async function fetchAuthority(mint: string, rpcUrl: string, fetcher: typeof fetch = fetch, now = () => new Date()): Promise<Slot<AuthorityData>> {
  const path = `solana:getAccountInfo(${mint})`;
  try {
    const res = await fetcher(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed", commitment: "finalized" }] }),
      signal: AbortSignal.timeout(5000),
    });
    const fetchedAt = now().toISOString();
    if (res.status !== 200) return { state: "unavailable", reason: `HTTP_${res.status}`, path, httpStatus: res.status, fetchedAt };
    const j = (await res.json()) as { result?: { value?: RpcValue }; error?: unknown };
    if (j.error || !j.result || !("value" in j.result)) return { state: "unavailable", reason: "RPC_ERROR", path, httpStatus: 200, fetchedAt };
    const p = parseMintAccount(j.result.value ?? null);
    if (!p.ok) return { state: "unavailable", reason: p.reason, path, httpStatus: 200, fetchedAt };
    return { state: "ok", data: p.data, path, httpStatus: 200, fetchedAt };
  } catch (e) {
    return { state: "unavailable", reason: `FETCH_${e instanceof Error ? e.name : "ERROR"}`, path, fetchedAt: now().toISOString() };
  }
}
