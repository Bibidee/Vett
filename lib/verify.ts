import canonicalize from "canonicalize";
import { GENESIS, MEMO_PROGRAM, PUBLIC_RPC, trustedSigner } from "./signers.ts";

/**
 * Independent receipt verification (browser and `scripts/verify-receipt.mjs`). A receipt verifies only if ALL hold:
 * the card hash recomputes, the transaction exists on the expected cluster (genesis hash), it succeeded, it carries a
 * Memo-program instruction in the expected format for this check and hash, its fee payer is a trusted signer for that
 * network (and, for v2 cards, the signer bound into the card), and it reached the reported commitment. A matching
 * memo alone is not enough (A-15).
 * A receipt proves the card was not changed after sealing; it does not prove the upstream evidence was correct.
 */
export type VerifyStatus = "finalized" | "confirmed" | "mismatch" | "unavailable";
export interface VerifyStep { name: string; ok: boolean; detail: string }
export interface VerifyResult { status: VerifyStatus; computedHash: string | null; memo: string | null; signer: string | null; steps: VerifyStep[] }

type Rpc = (method: string, params: unknown[]) => Promise<unknown>;
export function rpcClient(url: string, f: typeof fetch = fetch): Rpc {
  return async (method, params) => {
    const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const j = (await r.json()) as { result?: unknown; error?: { message?: string } };
    if (j.error) throw new Error(j.error.message ?? "RPC error");
    return j.result;
  };
}

/**
 * RPC for the browser verifier. Public mainnet RPC refuses browser requests, so mainnet reads go through Vett's
 * read-only relay (/api/rpc/mainnet-beta: three read methods, forwarded unchanged); devnet is read directly. The CLI
 * always reads the RPC directly.
 */
export const browserRpc = (network: string): Rpc | undefined => (network === "mainnet-beta" ? rpcClient("/api/rpc/mainnet-beta") : undefined);
export const viaRelay = (network: string) => network === "mainnet-beta";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export async function sha256Hex(s: string) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); }
export const MEMO_RE = /^vett:(v1|v2):([0-9A-HJKMNP-TV-Z]{26}):([0-9a-f]{64})$/;

interface ParsedIx { programId?: string; program?: string; parsed?: unknown }
interface Tx { meta?: { err: unknown } | null; transaction?: { message?: { accountKeys?: { pubkey: string; signer: boolean }[]; instructions?: ParsedIx[] } } }

export async function verifyReceipt(o: { checkId: string; card: unknown; signature: string; network: string; rpc?: Rpc; sealedAt?: string | null }): Promise<VerifyResult> {
  const steps: VerifyStep[] = [];
  const step = (name: string, ok: boolean, detail: string) => { steps.push({ name, ok, detail }); return ok; };
  const done = (status: VerifyStatus, extra: Partial<VerifyResult> = {}): VerifyResult => ({ status, computedHash: null, memo: null, signer: null, steps, ...extra });
  const rpc = o.rpc ?? rpcClient(PUBLIC_RPC[o.network] ?? PUBLIC_RPC["mainnet-beta"]);

  const canon = canonicalize(o.card);
  if (!canon) return done("mismatch", { steps: [{ name: "canonical JSON", ok: false, detail: "card could not be canonicalised" }] });
  const computedHash = await sha256Hex(canon);
  step("hash recomputed", true, `sha256(JCS(card)) = ${computedHash}`);

  let genesis: unknown, tx: Tx | null, st: { value?: ({ confirmationStatus?: string; err?: unknown } | null)[] } | null;
  try {
    [genesis, tx, st] = await Promise.all([
      rpc("getGenesisHash", []),
      rpc("getTransaction", [o.signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]) as Promise<Tx | null>,
      rpc("getSignatureStatuses", [[o.signature], { searchTransactionHistory: true }]) as Promise<typeof st>,
    ]);
  } catch (e) {
    step("RPC reachable", false, e instanceof Error ? e.message : "RPC failed");
    return done("unavailable", { computedHash });
  }
  if (!step("expected network", genesis === GENESIS[o.network], `cluster genesis ${String(genesis)} ${genesis === GENESIS[o.network] ? "=" : "≠"} ${o.network}`)) return done("mismatch", { computedHash });
  if (!tx) { step("transaction found", false, "not found on this cluster (yet)"); return done("unavailable", { computedHash }); }
  step("transaction found", true, o.signature);
  // Fail closed: success must be positively established (meta present AND err exactly null).
  if (!tx.meta) { step("transaction succeeded", false, "no transaction metadata returned; success cannot be established"); return done("unavailable", { computedHash }); }
  if (!step("transaction succeeded", tx.meta.err === null, tx.meta.err === null ? "meta.err = null" : `failed or unknown: ${JSON.stringify(tx.meta.err ?? "err field missing")}`)) return done("mismatch", { computedHash });

  const ix = (tx.transaction?.message?.instructions ?? []).find((i) => i.programId === MEMO_PROGRAM);
  const memo = typeof ix?.parsed === "string" ? ix.parsed : null;
  if (!step("Memo program instruction", Boolean(memo), memo ? `program ${MEMO_PROGRAM}` : "no SPL Memo instruction")) return done("mismatch", { computedHash });
  const m = MEMO_RE.exec(memo!);
  if (!step("memo format", Boolean(m), memo!)) return done("mismatch", { computedHash, memo });
  const cardV = (o.card as { v?: number })?.v;
  const expectV = cardV === 2 ? "v2" : "v1";
  if (!step("memo version", m![1] === expectV, `${m![1]} (card v${cardV ?? 1} expects ${expectV})`)) return done("mismatch", { computedHash, memo });
  if (!step("check id", m![2] === o.checkId, `${m![2]} ${m![2] === o.checkId ? "=" : "≠"} ${o.checkId}`)) return done("mismatch", { computedHash, memo });
  if (!step("hash committed", m![3] === computedHash, m![3] === computedHash ? "memo hash = recomputed hash" : `memo ${m![3]} ≠ recomputed ${computedHash}`)) return done("mismatch", { computedHash, memo });

  const signer = tx.transaction?.message?.accountKeys?.find((k) => k.signer)?.pubkey ?? null;
  const trusted = signer ? trustedSigner(signer, o.network, o.sealedAt ?? null) : null;
  const bound = (o.card as { seal?: { signer?: string; network?: string } })?.seal;
  if (!step("trusted signer", Boolean(trusted), signer ? `${signer} ${trusted ? `(registry: ${trusted.note})` : "is not in the signer registry for " + o.network}` : "no signer")) return done("mismatch", { computedHash, memo, signer });
  if (cardV === 2) {
    // v2 cards must carry the seal; a v2 card without one cannot be bound and never verifies.
    if (!bound?.signer || !bound?.network) { step("signer bound in card", false, "v2 card has no seal (signer/network)"); return done("mismatch", { computedHash, memo, signer }); }
    if (!step("signer bound in card", bound.signer === signer && bound.network === o.network, `card seal: ${bound.signer} on ${bound.network}`)) return done("mismatch", { computedHash, memo, signer });
  } else {
    step("signer bound in card", true, "legacy v1 card: no binding in this format; signer checked against the registry only");
  }

  // Fail closed: commitment must be reported as confirmed or finalized, with no error, by getSignatureStatuses.
  const sv = st?.value?.[0] ?? null;
  const cs = sv?.confirmationStatus ?? null;
  const committed = (cs === "finalized" || cs === "confirmed") && (sv?.err === null || sv?.err === undefined);
  if (!step("commitment", committed, sv ? `${cs ?? "no status"}${sv.err ? `, err ${JSON.stringify(sv.err)}` : ""}` : "signature status not returned")) return done("unavailable", { computedHash, memo, signer });
  return { status: cs === "finalized" ? "finalized" : "confirmed", computedHash, memo, signer, steps };
}
