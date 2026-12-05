import { normalize } from "./extract/normalize";
import { apply } from "./rules";
import type { Claim, EvidenceSet, RuleResult } from "./types";

/**
 * A token's case file: the promises most Solana promotions make, each tested by the same versioned rules as a
 * promotion check. These are NOT claims anyone necessarily made about this token, and the page says so. Unsealed and
 * never counted in the Shill Ledger. No score: each line stands on its own (INV-04).
 */
export const COMMON_PROMISES: { id: string; says: string; claim: Partial<Claim> & Pick<Claim, "type"> }[] = [
  { id: "lp_locked", says: "Liquidity is locked", claim: { type: "liquidity_locked", operator: null, value: null } },
  { id: "lp_kept", says: "No liquidity has been pulled", claim: { type: "liquidity_no_removal", operator: "is", value: null } },
  { id: "mint_off", says: "Mint authority is renounced", claim: { type: "authority_revoked", authority: "mint" } },
  { id: "freeze_off", says: "Freeze authority is renounced", claim: { type: "authority_revoked", authority: "freeze" } },
  { id: "dev_small", says: "The dev wallet holds under 5%", claim: { type: "dev_holding", operator: "<", value: 5, subject: "dev_wallet" } },
  { id: "top10_small", says: "Top 10 wallets hold under 30%", claim: { type: "top10_share", operator: "<", value: 30 } },
  { id: "holders", says: "1,000+ holders", claim: { type: "holder_count", operator: ">=", value: 1000 } },
];

export interface CaseLine { id: string; says: string; proposition: string; result: RuleResult }

export function promiseClaim(p: (typeof COMMON_PROMISES)[number]): Claim {
  return normalize({
    operator: null, value: null, unit: null, authority: null, span: p.says, negated: false, modality: "asserted", subject: null, ambiguity: null,
    ...p.claim,
  } as Claim);
}

export function caseLines(e: EvidenceSet): CaseLine[] {
  return COMMON_PROMISES.map((p) => {
    const c = promiseClaim(p);
    return { id: p.id, says: p.says, proposition: c.proposition ?? p.says, result: apply(c, e) };
  });
}

/** Facts shown with the case file, straight from the evidence (no derived score). */
export function caseFacts(e: EvidenceSet) {
  const info = e.info.state === "ok" ? e.info.data : null;
  const pool = e.pool.state === "ok" ? e.pool.data : null;
  const auth = e.authority.state === "ok" ? e.authority.data : null;
  const liq = e.liq.state === "ok" ? e.liq.data : null;
  const removals = liq ? liq.events.filter((x) => x.kind === "remove") : null;
  return {
    name: info?.name ?? null, symbol: info?.symbol ?? null, imageUrl: info?.imageUrl ?? null,
    priceUsd: pool?.priceUsd ?? null, priceChange24hPct: pool?.priceChange24hPct ?? null, fdvUsd: pool?.fdvUsd ?? null, marketCapUsd: pool?.marketCapUsd ?? null,
    volume24hUsd: pool?.volume24hUsd ?? null, mainPoolReserveUsd: pool?.reserveUsd ?? null, listedReserveUsd: pool?.listedReserveUsd ?? null,
    venue: { launchedOn: e.listing?.state === "ok" ? e.listing.data.earliestDex ?? null : null, tradesOn: pool?.dex ?? null, graduated: e.market?.state === "ok" ? e.market.data.launchpad?.completed ?? null : null, graduatedAt: e.market?.state === "ok" ? e.market.data.launchpad?.completedAt ?? null : null },
    listedPools: pool?.listedPools ?? null, lockedPct: pool?.lockedLiquidityPct ?? null, dex: pool?.dex ?? null, poolAddress: pool?.poolAddress ?? null, poolCreatedAt: pool?.createdAt ?? null,
    holders: info?.holdersCount ?? null, top10Pct: info?.top10Pct ?? null, devPct: info?.developerHoldingPct ?? null, holdersUpdatedAt: info?.holdersUpdatedAt ?? null,
    distribution: info?.distribution ?? null,
    program: auth?.program ?? null, extensions: auth?.extensions ?? [], mintState: auth?.mintState?.state ?? null, freezeState: auth?.freezeState?.state ?? null,
    removals: removals ? { count: removals.length, usd: removals.reduce((s, x) => s + x.volumeUsd, 0), last: removals.map((x) => x.at).sort().at(-1) ?? null, complete: liq?.complete ?? false } : null,
    chart: e.chart?.state === "ok" ? e.chart.data.candles : [],
    readAt: e.now, noPool: e.noPool,
  };
}
export type CaseFacts = ReturnType<typeof caseFacts>;
