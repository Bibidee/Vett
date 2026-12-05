import { ulid } from "ulid";
import { apply } from "./rules";
import { buildCard, hashCard, memoFor, type CardContext } from "./card";
import type { MemoSender } from "./receipt";
import { RULESET_VERSION, RULE_VERSIONS } from "./rules/registry";
import { UnsupportedToken } from "./evidence";
import type { Claim, EvidenceSet, RuleResult } from "./types";
import type { EvidenceRow, Store } from "./store";

export interface CheckDeps {
  store: Store;
  extract: (text: string, token: string) => Promise<{ claims: Claim[]; extractor: string }>;
  collect: (token: string) => Promise<{ evidence: EvidenceSet; pool: string | null; dex: string | null }>;
  /** Null when no receipt key is configured: checks still complete, without a receipt. */
  sender: MemoSender | null;
  rulesVersion: string;
  network: string;
  now?: () => Date;
  log?: (o: Record<string, unknown>) => void;
  /** Injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  confirmTimeoutMs?: number;
}

/** Receipt attempt policy: bounded broadcasts, exponential backoff, a lease long enough to send and confirm. */
export const RECEIPT_MAX_ATTEMPTS = 6;
export const RECEIPT_LEASE_SEC = 90;
const backoffSec = (attempts: number) => Math.min(3600, 30 * 2 ** attempts);

const defaultLog = (o: Record<string, unknown>) => console.log(JSON.stringify(o));

export const newCheckId = () => ulid();

/** Evidence rows hold only the fields used, never raw responses (retention rule). */
export function evidenceRows(e: EvidenceSet): EvidenceRow[] {
  const rows: EvidenceRow[] = [];
  const add = (key: string, s: EvidenceSet[keyof EvidenceSet]) => {
    if (typeof s !== "object" || s === null || !("state" in s) || s.state === "skipped") return;
    const sl = s as { state: string; path?: string; httpStatus?: number; fetchedAt?: string; data?: unknown };
    rows.push({ key, path: sl.path ?? "", httpStatus: sl.httpStatus ?? null, fetchedAt: sl.fetchedAt ?? null, extract: sl.state === "ok" ? sl.data : null, ok: sl.state === "ok" });
  };
  add("info", e.info); add("pool", e.pool); add("liquidity_events", e.liq); add("authority", e.authority);
  if (e.market) add("market", e.market);
  if (e.listing) add("listing", e.listing);
  if (e.chart) add("price_history", e.chart);
  return rows;
}

/** Market snapshot for the card header and charts. Uses only fields already fetched; missing parts stay null. */
export function contextFrom(e: EvidenceSet): CardContext {
  const info = e.info.state === "ok" ? e.info.data : null;
  const pool = e.pool.state === "ok" ? e.pool.data : null;
  const chart = e.chart?.state === "ok" ? e.chart.data : null;
  const paths = [e.info, e.pool, e.chart].flatMap((s) => (s && s.state === "ok" ? [s.path] : []));
  return {
    name: info?.name ?? null, symbol: info?.symbol ?? null, imageUrl: info?.imageUrl ?? null,
    priceUsd: pool?.priceUsd ?? null, priceChange24hPct: pool?.priceChange24hPct ?? null, marketCapUsd: pool?.marketCapUsd ?? null, fdvUsd: pool?.fdvUsd ?? null,
    liquidityUsd: pool?.reserveUsd ?? null, volume24hUsd: pool?.volume24hUsd ?? null,
    holders: info?.holdersCount ?? null, distribution: info?.distribution ?? null,
    chart: chart?.candles ?? [], chartTimeframe: chart?.timeframe ?? null, sourcePaths: paths,
    venue: { launchedOn: e.listing?.state === "ok" ? e.listing.data.earliestDex ?? null : null, tradesOn: pool?.dex ?? null, graduated: e.market?.state === "ok" ? e.market.data.launchpad?.completed ?? null : null, graduatedAt: e.market?.state === "ok" ? e.market.data.launchpad?.completedAt ?? null : null },
  };
}

export async function runCheck(id: string, d: CheckDeps): Promise<void> {
  const log = d.log ?? defaultLog;
  const fail = async (code: string) => { await d.store.patchCheck(id, { status: "failed", errorCode: code }); log({ stage: "failed", checkId: id, code }); };
  try {
    const check = await d.store.getCheck(id);
    if (!check) return;
    await d.store.patchCheck(id, { status: "extracting" });
    const [ex, ev] = await Promise.allSettled([d.extract(check.inputText, check.tokenAddress), d.collect(check.tokenAddress)]);
    if (ex.status === "rejected") return fail("EXTRACTION_FAILED");
    if (ev.status === "rejected" && ev.reason instanceof UnsupportedToken) return fail("UNSUPPORTED_TOKEN");
    const { claims, extractor } = ex.value;
    // A pool or wallet address pasted as the token: refuse rather than check the wrong thing (A-14).
    if (ev.status === "fulfilled" && ev.value.evidence.authority.state === "unavailable" && ev.value.evidence.authority.reason === "NOT_A_MINT") return fail("NOT_A_MINT");
    // A collector crash is treated as unavailable evidence: Can't verify, never Contradicted (INV-02).
    const dead = { state: "unavailable" as const, reason: "EVIDENCE_ERROR" };
    const col = ev.status === "fulfilled" ? ev.value : { evidence: { now: (d.now?.() ?? new Date()).toISOString(), noPool: false, info: dead, pool: dead, liq: dead, authority: dead } as EvidenceSet, pool: null, dex: null };
    log({ stage: "evidence", checkId: id, ok: ev.status === "fulfilled" });
    await d.store.patchCheck(id, { status: "fetching", poolAddress: col.pool, poolDex: col.dex });
    await d.store.saveEvidence(id, evidenceRows(col.evidence));

    const results: RuleResult[] = claims.map((c) => apply(c, col.evidence));
    const rows = evidenceRows(col.evidence);
    const seal = d.sender ? { network: d.network, signer: d.sender.signer, memoVersion: "v2" as const } : undefined;
    const manifest = { ruleset: RULESET_VERSION, rules: { ...RULE_VERSIONS }, evidence: rows.map((r) => ({ key: r.key, path: r.path, fetchedAt: r.fetchedAt, httpStatus: r.httpStatus, ok: r.ok, data: r.extract })), note: "Fields as read from each source at fetchedAt. On-chain data powered by Coingecko API; Solana RPC for authorities." };
    const card = buildCard({ seal, manifest, context: contextFrom(col.evidence), checkId: id, token: check.tokenAddress, pool: col.pool, dex: col.dex, rulesVersion: d.rulesVersion, extractor, text: check.inputText, checkedAt: col.evidence.now, claims, results });
    const hash = hashCard(card);
    await d.store.saveRuled(id, claims, results, card, hash);
    log({ stage: "ruled", checkId: id, claims: claims.length, extractor });
    await ensureReceipt(id, d);
  } catch (e) {
    log({ stage: "error", checkId: id, err: e instanceof Error ? e.message : "unknown" });
    await fail("INTERNAL_ERROR").catch(() => {});
  }
}

/**
 * Writes (or reconciles) the Solana receipt for a sealed card. Safe to call concurrently and repeatedly: an atomic
 * lease admits one caller; a stored signature is checked on chain before anything is resent; broadcasts are capped.
 * Verdicts never depend on this succeeding (P0-06).
 */
export async function ensureReceipt(id: string, d: CheckDeps): Promise<"confirmed" | "pending" | "failed" | "busy" | "none"> {
  const log = d.log ?? defaultLog;
  const sleep = d.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  if (!d.sender) return "none";
  const c = await d.store.getCheck(id);
  if (!c?.card || !c.cardHash) return "none";
  const version = c.card.v === 2 ? "v2" : "v1";
  const memo = memoFor(id, c.cardHash, version);
  const lease = await d.store.claimReceipt(id, { network: d.network, memo, signer: d.sender.signer, memoVersion: version }, RECEIPT_LEASE_SEC, RECEIPT_MAX_ATTEMPTS);
  if (!lease) { const r = await d.store.getReceipt(id); return r?.status === "confirmed" || r?.status === "finalized" ? "confirmed" : "busy"; }
  const s = d.sender;
  try {
    if (lease.signature) {
      const st = await s.status(lease.signature);
      if (st === "confirmed" || st === "finalized") { await d.store.markConfirmed(id, st === "finalized"); log({ stage: "receipt", checkId: id, status: st, reconciled: true }); return "confirmed"; }
      const age = lease.submittedAt ? Date.now() - Date.parse(lease.submittedAt) : Infinity;
      if (st !== "failed" && age < 120_000) { await d.store.releaseReceipt(id, 20); return "pending"; } // may still land: wait, never double-send
    }
    const prepared = await s.prepare(memo);
    await d.store.markSubmitted(id, prepared.signature); // persisted BEFORE broadcast
    try { await s.send(prepared); } catch (e) {
      const terminal = lease.attempts + 1 >= RECEIPT_MAX_ATTEMPTS;
      await d.store.markFailed(id, `send: ${e instanceof Error ? e.message : "error"}`, backoffSec(lease.attempts + 1), terminal, true);
      log({ stage: "receipt", checkId: id, status: "send_failed", attempt: lease.attempts + 1 });
      return terminal ? "failed" : "pending";
    }
    const deadline = Date.now() + (d.confirmTimeoutMs ?? 30_000);
    while (Date.now() < deadline) {
      const st = await s.status(prepared.signature);
      if (st === "confirmed" || st === "finalized") { await d.store.markConfirmed(id, st === "finalized"); log({ stage: "receipt", checkId: id, status: st }); return "confirmed"; }
      if (st === "failed") { await d.store.markFailed(id, "transaction failed on chain", backoffSec(lease.attempts + 1), lease.attempts + 1 >= RECEIPT_MAX_ATTEMPTS, true); return "pending"; }
      await sleep(1500);
    }
    await d.store.releaseReceipt(id, 30); // submitted, not yet confirmed: reconcile on the next call
    return "pending";
  } catch (e) {
    await d.store.markFailed(id, e instanceof Error ? e.message : "error", backoffSec(lease.attempts + 1), false).catch(() => {});
    log({ stage: "receipt", checkId: id, status: "error", err: e instanceof Error ? e.name : "unknown" });
    return "pending";
  }
}
