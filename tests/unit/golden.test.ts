import { describe, expect, it } from "vitest";
import { apply } from "@/lib/rules";
import { RULESET_VERSION, RULE_VERSIONS } from "@/lib/rules/registry";
import type { Claim, EvidenceSet } from "@/lib/types";

/**
 * Golden behaviour for rules 2.0.0. If any expectation here changes, the rule's behaviour changed: bump its version in
 * lib/rules/registry.ts and add a new golden table rather than editing this one (A-16).
 */
const NOW = "2026-12-04T12:00:00Z";
const ok = <T,>(data: T) => ({ state: "ok" as const, data, path: "/g", httpStatus: 200, fetchedAt: NOW });
const E: EvidenceSet = {
  now: NOW, noPool: false,
  info: ok({ name: "G", symbol: "G", imageUrl: null, distribution: null, developerAddress: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p", developerHoldingPct: 3, holdersCount: 4200, top10Pct: 33, holdersUpdatedAt: "2026-12-04T09:00:00Z" }),
  pool: ok({ lockedLiquidityPct: 97, reserveUsd: 50_000, dex: "pumpswap", mainPoolShare: 0.95, listedPools: 2, listedComplete: true, createdAt: "2026-10-01T00:00:00Z" }),
  liq: ok({ events: [], complete: true }),
  authority: ok({ mint: null, freeze: "x", mintState: { state: "null" }, freezeState: { state: "set", key: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p" }, program: "spl-token", extensions: [] }),
};
const c = (p: Partial<Claim> & Pick<Claim, "type">): Claim => ({ operator: null, value: null, unit: null, authority: null, span: "s", modality: "asserted", negated: false, subject: "dev_wallet", ...p });

/** Record of 2.0.0 behaviour (main pool read alone). Kept for audit; not executed since R-LIQ-LOCK moved to 2.1.0. */
export const GOLDEN_2_0_0_RECORD: [string, Claim, string][] = [
  ["lock ≥95", c({ type: "liquidity_locked", operator: ">=", value: 95 }), "supported/OK"],
  ["lock =100", c({ type: "liquidity_locked", operator: "=", value: 100 }), "cant_verify/BETWEEN_THRESHOLDS"],
  ["lock ≤50", c({ type: "liquidity_locked", operator: "<=", value: 50 }), "contradicted/LOCKED_MISMATCH"],
  ["burned", c({ type: "liquidity_burned" }), "cant_verify/BURN_NOT_VERIFIABLE"],
  ["no removal", c({ type: "liquidity_no_removal" }), "supported/OK"],
  ["dev ≈0", c({ type: "dev_holding", operator: "~", value: 0 }), "contradicted/HOLDING_MISMATCH"],
  ["dev >2", c({ type: "dev_holding", operator: ">", value: 2 }), "supported/OK"],
  ["team ≤0", c({ type: "dev_holding", operator: "<=", value: 0, subject: "team" }), "cant_verify/SCOPE_BROADER_THAN_EVIDENCE"],
  ["holders ≥5000", c({ type: "holder_count", operator: ">=", value: 5000 }), "cant_verify/BETWEEN_THRESHOLDS"],
  ["holders ≥10000", c({ type: "holder_count", operator: ">=", value: 10000 }), "contradicted/COUNT_MISMATCH"],
  ["top10 <30", c({ type: "top10_share", operator: "<", value: 30 }), "cant_verify/BETWEEN_THRESHOLDS"],
  ["top10 <25", c({ type: "top10_share", operator: "<", value: 25 }), "contradicted/SHARE_MISMATCH"],
  ["auth both", c({ type: "authority_revoked", authority: "both", operator: "is" }), "contradicted/AUTHORITY_SET"],
  ["auth mint", c({ type: "authority_revoked", authority: "mint", operator: "is" }), "supported/OK"],
  ["future holders", c({ type: "holder_count", operator: ">=", value: 10000, modality: "future" }), "cant_verify/NOT_ASSERTED"],
];

/** 2.1.0: only R-LIQ-LOCK changed (token-wide interval: share 0.95 × 97% → [92.15%, 97.15%]). */
const GOLDEN_2_1_0: [string, Claim, string][] = GOLDEN_2_0_0_RECORD.map(([n, c, w]) =>
  n === "lock ≥95" ? [n, c, "cant_verify/SCOPE_UNRESOLVED"] : n === "lock =100" ? [n, c, "cant_verify/SCOPE_UNRESOLVED"] : [n, c, w]);

describe(`golden verdicts for rules ${RULESET_VERSION}`, () => {
  it("ruleset 2.2.0: new rules at 2.2.0, R-LIQ-LOCK at 2.1.0, every other rule unchanged at 2.0.0", () => {
    expect(RULESET_VERSION).toBe("2.2.0");
    const { "R-LIQ-LOCK": lock, "R-MCAP": a, "R-AGE": b, "R-GRAD": g, ...rest } = RULE_VERSIONS;
    expect([lock, a, b, g]).toEqual(["2.1.0", "2.2.0", "2.2.0", "2.2.0"]);
    expect(new Set(Object.values(rest))).toEqual(new Set(["2.0.0"]));
  });
  for (const [name, claim, want] of GOLDEN_2_1_0) {
    it(name, () => { const r = apply(claim, E, new Set()); expect(`${r.verdict}/${r.reason}`).toBe(want); });
  }
});

/**
 * 2.2.0 market rules. Fixture: market cap $2.0M now (FDV only), 7-day price range 0.5x to 3x of now; main pool first listed 10 h ago,
 * list complete; launchpad not graduated (62%).
 */
const NOW_MS = Date.parse(NOW);
const M: EvidenceSet = {
  ...E,
  market: ok({ priceUsd: 0.002, marketCapUsd: null, fdvUsd: 2_000_000, launchpad: { completed: false, graduationPct: 62, completedAt: null, destinationPool: null } }),
  listing: ok({ pools: 2, complete: true, earliestCreatedAt: new Date(NOW_MS - 10 * 3_600_000).toISOString() }),
  chart: ok({ candles: [[1, 0.001], [2, 0.002]], timeframe: "4h", highMax: 0.006, lowMin: 0.001, fromTs: 1, toTs: 2 }),
};
const GOLDEN_2_2_0: [string, Claim, string, EvidenceSet?][] = [
  ["mcap ≈2M now", c({ type: "market_cap", operator: "~", value: 2_100_000 }), "supported/OK"],
  ["mcap ≥1M now", c({ type: "market_cap", operator: ">=", value: 1_000_000 }), "supported/OK"],
  ["mcap ≥5M: reached earlier in the window (3x = 6M)", c({ type: "market_cap", operator: ">=", value: 5_000_000 }), "cant_verify/MOVED_SINCE"],
  ["mcap ≥10M: never reached in 7 days", c({ type: "market_cap", operator: ">=", value: 10_000_000 }), "contradicted/NEVER_REACHED"],
  ["mcap ≈0.4M: below the window's low (1M)", c({ type: "market_cap", operator: "~", value: 400_000 }), "contradicted/NEVER_REACHED"],
  ["mcap ≤1.5M: was lower earlier", c({ type: "market_cap", operator: "<=", value: 1_500_000 }), "cant_verify/MOVED_SINCE"],
  ["mcap, no price history: never Contradicted", c({ type: "market_cap", operator: ">=", value: 10_000_000 }), "cant_verify/NO_HISTORY", { ...M, chart: { state: "unavailable", reason: "HTTP_500" } }],
  ["mcap, market data missing", c({ type: "market_cap", operator: ">=", value: 1 }), "cant_verify/EVIDENCE_UNAVAILABLE", { ...M, market: { state: "unavailable", reason: "HTTP_500" } }],
  ["mcap on a drained pool still reads, with a limitation", c({ type: "market_cap", operator: "~", value: 2_000_000 }), "supported/OK", { ...M, pool: ok({ lockedLiquidityPct: 100, reserveUsd: 0.01, dex: "pumpswap", mainPoolShare: 1, listedPools: 1, listedComplete: true, createdAt: "2026-10-01T00:00:00Z" }) }],
  ["mcap, other-token wording is ambiguous", c({ type: "market_cap", operator: ">=", value: 1, ambiguity: "may be about a different token" }), "cant_verify/AMBIGUOUS_CLAIM"],
  ["mcap, future promise", c({ type: "market_cap", operator: ">=", value: 1, modality: "future" }), "cant_verify/NOT_ASSERTED"],
  ["age ≥5h", c({ type: "token_age", operator: ">=", value: 5 }), "supported/OK"],
  ["age ≥48h: the mint may be older but the pool is 10 h", c({ type: "token_age", operator: ">=", value: 48 }), "cant_verify/MINT_MAY_BE_OLDER"],
  ["age ≤12h", c({ type: "token_age", operator: "<=", value: 12 }), "supported/OK"],
  ["age ≤2h: the token is older", c({ type: "token_age", operator: "<=", value: 2 }), "contradicted/TOKEN_OLDER"],
  ["age ≤12h, list incomplete: scope unknown", c({ type: "token_age", operator: "<=", value: 12 }), "cant_verify/SCOPE_UNKNOWN", { ...M, listing: ok({ pools: 20, complete: false, earliestCreatedAt: new Date(NOW_MS - 10 * 3_600_000).toISOString() }) }],
  ["age ≈10h", c({ type: "token_age", operator: "~", value: 10 }), "supported/OK"],
  ["age ≈1h: pool is 10 h old, token older", c({ type: "token_age", operator: "~", value: 1 }), "contradicted/TOKEN_OLDER"],
  ["age ≈48h: pool younger, mint may predate it", c({ type: "token_age", operator: "~", value: 48 }), "cant_verify/BETWEEN_THRESHOLDS"],
  ["graduated claimed, not graduated", c({ type: "graduated", operator: "is" }), "contradicted/GRADUATION_MISMATCH"],
  ["'not graduated' claimed, not graduated", c({ type: "graduated", operator: "is", negated: true }), "supported/OK"],
  ["graduated, completed", c({ type: "graduated", operator: "is" }), "supported/OK", { ...M, market: ok({ priceUsd: 1, marketCapUsd: 1, fdvUsd: 1, launchpad: { completed: true, graduationPct: 100, completedAt: "2026-12-04T10:00:00Z", destinationPool: "x" } }) }],
  ["graduated, no launchpad data", c({ type: "graduated", operator: "is" }), "cant_verify/NO_LAUNCHPAD_DATA", { ...M, market: ok({ priceUsd: 1, marketCapUsd: 1, fdvUsd: 1, launchpad: null }) }],
];
describe("golden verdicts for the 2.2.0 market rules", () => {
  it("drained pools carry a limitation that the value is on paper", () => {
    const r = apply(c({ type: "market_cap", operator: "~", value: 2_000_000 }), { ...M, pool: ok({ lockedLiquidityPct: 100, reserveUsd: 0.01, dex: "pumpswap", mainPoolShare: 1, listedPools: 1, listedComplete: true, createdAt: null }) }, new Set());
    expect(r.limitations?.some((l) => /under \$1,000/.test(l))).toBe(true);
  });
  for (const [name, claim, want, ev] of GOLDEN_2_2_0) {
    it(name, () => { const r = apply(claim, ev ?? M, new Set()); expect(`${r.verdict}/${r.reason}`).toBe(want); });
  }
});
