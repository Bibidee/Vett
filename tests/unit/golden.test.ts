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
  it("ruleset 2.1.0: R-LIQ-LOCK at 2.1.0, every other rule unchanged at 2.0.0", () => {
    expect(RULESET_VERSION).toBe("2.1.0");
    const { "R-LIQ-LOCK": lock, ...rest } = RULE_VERSIONS;
    expect(lock).toBe("2.1.0");
    expect(new Set(Object.values(rest))).toEqual(new Set(["2.0.0"]));
  });
  for (const [name, claim, want] of GOLDEN_2_1_0) {
    it(name, () => { const r = apply(claim, E, new Set()); expect(`${r.verdict}/${r.reason}`).toBe(want); });
  }
});
