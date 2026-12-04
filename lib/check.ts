import { ulid } from "ulid";
import { apply } from "./rules";
import { buildCard, hashCard, memoFor, type Card, type CardContext } from "./card";
import { UnsupportedToken } from "./evidence";
import type { Claim, EvidenceSet, RuleResult } from "./types";
import type { EvidenceRow, Store } from "./store";

export interface CheckDeps {
  store: Store;
  extract: (text: string, token: string) => Promise<{ claims: Claim[]; extractor: string }>;
  collect: (token: string) => Promise<{ evidence: EvidenceSet; pool: string | null; dex: string | null }>;
  sendMemo: (memo: string) => Promise<string>;
  rulesVersion: string;
  network: string;
  now?: () => Date;
  log?: (o: Record<string, unknown>) => void;
}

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
    const card = buildCard({ context: contextFrom(col.evidence), checkId: id, token: check.tokenAddress, pool: col.pool, dex: col.dex, rulesVersion: d.rulesVersion, extractor, text: check.inputText, checkedAt: col.evidence.now, claims, results });
    const hash = hashCard(card);
    await d.store.saveRuled(id, claims, results, card, hash);
    log({ stage: "ruled", checkId: id, claims: claims.length, extractor });
    await ensureReceipt(id, d, card, hash);
  } catch (e) {
    log({ stage: "error", checkId: id, err: e instanceof Error ? e.message : "unknown" });
    await fail("INTERNAL_ERROR").catch(() => {});
  }
}

/** Up to 3 send attempts per call. Verdicts stay visible whatever happens (P0-06). */
export async function ensureReceipt(id: string, d: CheckDeps, card?: Card, hash?: string): Promise<void> {
  const log = d.log ?? defaultLog;
  const existing = await d.store.getReceipt(id);
  if (existing?.status === "confirmed") return;
  if (!card || !hash) {
    const c = await d.store.getCheck(id);
    if (!c?.card || !c.cardHash) return;
    card = c.card; hash = c.cardHash;
  }
  const memo = memoFor(id, hash);
  let attempts = existing?.attempts ?? 0;
  for (let i = 0; i < 3; i++) {
    attempts++;
    try {
      const signature = await d.sendMemo(memo);
      await d.store.upsertReceipt({ checkId: id, network: d.network, memo, signature, status: "confirmed", attempts, confirmedAt: (d.now?.() ?? new Date()).toISOString() });
      await d.store.patchCheck(id, { status: "complete" });
      log({ stage: "receipt", checkId: id, status: "confirmed" });
      return;
    } catch (e) {
      log({ stage: "receipt", checkId: id, status: "send_failed", attempt: attempts, err: e instanceof Error ? e.name : "unknown" });
      await d.store.upsertReceipt({ checkId: id, network: d.network, memo, signature: null, status: i === 2 ? "failed" : "pending", attempts, confirmedAt: null });
    }
  }
}
