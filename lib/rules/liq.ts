import type { Claim, EvidenceSet, RuleResult } from "../types";
import { HOUR_MS, OPW, cant, compare, fmt, noPool, precheck, ref, result, unavailable } from "./util";

/** Below this reserve the pool is effectively empty and a "% locked" figure is meaningless (AUDIT A-03). */
export const MIN_RESERVE_USD = 1_000;
/** A removal this recent may not be reflected in the daily locked % yet. */
export const RECENT_REMOVAL_MS = 48 * HOUR_MS;
/** CoinGecko liquidity-event history starts here (docs: "Event history is available from May 2026 onwards"). */
export const LIQ_HISTORY_FROM = "2026-05-01T00:00:00Z";

function removals(e: EvidenceSet) {
  if (e.liq.state !== "ok") return null;
  const rem = e.liq.data.events.filter((x) => x.kind === "remove");
  const usd = rem.reduce((s, x) => s + x.volumeUsd, 0);
  const latest = rem.map((x) => Date.parse(x.at)).filter((t) => !Number.isNaN(t)).sort((a, b) => b - a)[0] ?? null;
  return { count: rem.length, usd, latest, complete: e.liq.data.complete === true };
}

const LOCK_LIMITS = [
  "Locked % is Coingecko's daily figure for the main pool. It is a share of the LP that exists now, so it is not proof that LP tokens were burned.",
];

/**
 * R-LIQ-LOCK: "X% of LP locked" (plain "LP locked" read as ≥ 95%), compared against the claim itself (A-01), at the
 * TOKEN's scope. Only the main pool's lock is read, so token-wide locked liquidity (reserve-weighted over the pools
 * Coingecko lists) is known only as an interval: lo = share × L (other pools 0% locked), hi = lo + (1 − share) × 100.
 * A verdict needs the whole interval on one side of the claim; otherwise Can't verify. No share threshold is assumed.
 */
export function applyLiqLock(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-LIQ-LOCK" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "pool", e.pool); if (un) return un;
  if (e.pool.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Pool data unavailable.");
  const evidence = [...ref("pool", e.pool), ...ref("liquidity_events", e.liq)];
  const { lockedLiquidityPct: L, reserveUsd, mainPoolShare, listedPools, listedComplete } = e.pool.data;
  const r = removals(e);
  const share = mainPoolShare ?? null;
  const lo = L !== null && share !== null ? share * L : null;
  const hi = lo !== null && share !== null ? lo + (1 - share) * 100 : null;
  const r2 = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);
  const actual = { lockedLiquidityPct: L, reserveUsd, mainPoolSharePct: share === null ? null : Math.round(share * 1000) / 10, listedPools: listedPools ?? null, tokenWideLockedMinPct: r2(lo), tokenWideLockedMaxPct: r2(hi), removeEvents: r?.count ?? null };
  if (c.negated) return cant(ID, "AMBIGUOUS_CLAIM", "A denied lock claim is not checked.", evidence, actual);
  if (c.value === null || c.value < 0 || c.value > 100 || !c.operator) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable percentage.", evidence, actual);
  if (L === null) return cant(ID, "FIELD_MISSING", "Locked-liquidity data was not returned for this pool.", evidence, actual);
  if (reserveUsd === null || reserveUsd < MIN_RESERVE_USD)
    return cant(ID, "POOL_EMPTY_OR_UNKNOWN", `The main pool holds ${reserveUsd === null ? "an unknown amount" : `$${fmt(reserveUsd)}`} of liquidity, so a locked percentage says nothing about how much is locked.`, evidence, actual);
  if (listedComplete !== true || share === null || lo === null || hi === null)
    return cant(ID, "SCOPE_UNKNOWN", "The token may have more pools than the data source returned, so token-wide locked liquidity cannot be bounded.", evidence, actual);
  if (r && r.latest !== null && Date.parse(e.now) - r.latest < RECENT_REMOVAL_MS)
    return cant(ID, "STALE_VS_RECENT_REMOVAL", "Liquidity was removed in the last 48 hours; the daily locked figure may not reflect it yet.", evidence, actual);
  const t = c.operator === "~" ? { pad: 2, gap: 10 } : c.operator === "=" ? { pad: 1, gap: 5 } : { pad: 0.5, gap: 5 };
  // Interval comparison: Supported only if both ends support; Contradicted only if both ends contradict.
  const atLo = compare(lo, c.operator, c.value, t);
  const atHi = compare(hi, c.operator, c.value, t);
  const out = atLo === atHi ? atLo : "band";
  const claim = `claim: ${OPW[c.operator]} ${fmt(c.value)}%`;
  const single = share >= 0.9995;
  const scope = single ? `the only liquidity among ${listedPools} listed pool(s)` : `${listedPools} listed pools; the main pool holds ${fmt(share * 100)}% of the liquidity and is ${fmt(L)}% locked, the other pools' locks are not read`;
  const limitations = [...LOCK_LIMITS, "Token-wide figure is reserve-weighted over the pools Coingecko lists; pools it does not index are not covered."];
  const range = hi - lo < 0.01 ? `${fmt(lo)}%` : `between ${fmt(lo)}% and ${fmt(hi)}%`;
  if (out === "band") return cant(ID, single ? "BETWEEN_THRESHOLDS" : "SCOPE_UNRESOLVED", `Token-wide locked liquidity is ${range} (${scope}), which does not settle the claim (${claim}).`, evidence, actual, limitations);
  return result(ID, { verdict: out, actual, reason: out === "supported" ? "OK" : "LOCKED_MISMATCH", explanation: `Token-wide locked liquidity is ${range} (${scope}) (${claim}).`, evidence, limitations });
}

/** R-LIQ-BURN: burning cannot be confirmed from lock % or event data, so it is never decided (A-02). */
export function applyLiqBurn(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-LIQ-BURN" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  const r = removals(e);
  const L = e.pool.state === "ok" ? e.pool.data.lockedLiquidityPct : null;
  const ctx = [L !== null ? `${fmt(L)}% locked` : null, r ? `${r.count} removal event(s)${r.count ? ` ($${fmt(r.usd)})` : ""}` : null].filter(Boolean).join(", ");
  return cant(ID, "BURN_NOT_VERIFIABLE", `Burned LP cannot be confirmed from the available data${ctx ? ` (context: ${ctx})` : ""}. A lock percentage is not proof of burning.`,
    [...ref("pool", e.pool), ...ref("liquidity_events", e.liq)], { lockedLiquidityPct: L, removeEvents: r?.count ?? null, removedUsd: r?.usd ?? null });
}

/** R-LIQ-PERM: absence of removals is not proof of a permanent lock. */
export function applyLiqPerm(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-LIQ-PERM" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  return cant(ID, "PERMANENCE_NOT_VERIFIABLE", "A permanent lock cannot be confirmed from the available data; no removals so far would not prove it.", ref("pool", e.pool));
}

/** R-LIQ-DUR: lock expiry is not exposed by the data source. */
export function applyLiqDuration(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-LIQ-DUR" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  return cant(ID, "LOCK_DURATION_UNAVAILABLE", "Lock duration or expiry is not available from the data source.", ref("pool", e.pool));
}

/** R-LIQ-REM: "no LP removed". Contradicted by any returned remove event; Supported only with complete history. */
export function applyLiqNoRemoval(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-LIQ-REM" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  const np = noPool(ID, e); if (np) return np;
  if (e.liq.state === "skipped") return cant(ID, "UNSUPPORTED_DEX", "Liquidity events are only available for PumpSwap and Meteora DAMM v2 pools.", ref("pool", e.pool));
  const un = unavailable(ID, "liquidity_events", e.liq); if (un) return un;
  const r = removals(e)!;
  const evidence = [...ref("pool", e.pool), ...ref("liquidity_events", e.liq)];
  const created = e.pool.state === "ok" ? e.pool.data.createdAt ?? null : null;
  const actual = { removeEvents: r.count, removedUsd: r.usd, historyComplete: r.complete, poolCreatedAt: created };
  const limitations = ["Counts removals by any liquidity provider in the main pool, not only the developer."];
  if (r.count > 0) return result(ID, { verdict: "contradicted", actual, reason: "REMOVALS_FOUND", explanation: `Data shows ${r.count} liquidity removal event(s) totalling about $${fmt(r.usd)}.`, evidence, limitations });
  if (!r.complete) return cant(ID, "EVIDENCE_INCOMPLETE", "Only part of the event history could be read, so “no removals” cannot be confirmed.", evidence, actual);
  if (!created || Date.parse(created) < Date.parse(LIQ_HISTORY_FROM)) return cant(ID, "HISTORY_BEFORE_COVERAGE", "The pool is older than the available event history (May 2026), so earlier removals cannot be ruled out.", evidence, actual);
  return result(ID, { verdict: "supported", actual, reason: "OK", explanation: "Data shows no liquidity removal events over the pool's full history.", evidence, limitations });
}
