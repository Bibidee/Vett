import { describe, expect, it } from "vitest";
import { buildLedger, wilson } from "@/lib/ledger";
import { parseInfo, parseOhlcv, parsePool } from "@/lib/evidence/coingecko";
import type { Card } from "@/lib/card";
import type { LedgerRow, SourceKind } from "@/lib/store";

const claim = (type: string, verdict: string, value: number | null, actual: Record<string, unknown> | null, reason = "OK") =>
  ({ type, span: "s", operator: null, value, unit: null, authority: null, verdict, actual, rule: "R", reason, explanation: "", evidence: [] });
const card = (id: string, at: string, claims: ReturnType<typeof claim>[], token = "T") => ({ v: 2, checkId: id, token, pool: null, dex: null, rulesVersion: "2.0.0", extractor: "x", text: "t", checkedAt: at, claims }) as unknown as Card;
const row = (id: string, at: string, claims: ReturnType<typeof claim>[], o: Partial<LedgerRow> & { sourceKind?: SourceKind } = {}): LedgerRow =>
  ({ card: card(id, at, claims, (o as { token?: string }).token ?? "T"), checkId: id, promotionId: o.promotionId ?? id, kind: o.kind ?? "initial", sourceKind: o.sourceKind ?? "collected_public", normFingerprint: o.normFingerprint ?? id, createdAt: at });

describe("Shill Ledger v2 (A-22)", () => {
  const rows = [
    row("a", "2026-12-01T00:00:00Z", [claim("holder_count", "contradicted", 5000, { holdersCount: 2500 }), claim("other", "cant_verify", null, null, "OUT_OF_SCOPE")]),
    row("b", "2026-12-03T00:00:00Z", [claim("holder_count", "supported", 1000, { holdersCount: 4000 }), claim("dev_holding", "contradicted", 0, { developerHoldingPct: 31 })]),
    // repost of a (same normalised fingerprint), later: must be merged
    row("a2", "2026-12-04T00:00:00Z", [claim("holder_count", "contradicted", 5000, { holdersCount: 2400 })], { normFingerprint: "a" }),
    // recheck of b: excluded from first-check stats
    row("b2", "2026-12-05T00:00:00Z", [claim("holder_count", "supported", 1000, { holdersCount: 4100 })], { promotionId: "b", kind: "recheck" }),
    // founder test: different cohort
    row("f", "2026-12-02T00:00:00Z", [claim("holder_count", "contradicted", 9, { holdersCount: 1 })], { sourceKind: "founder_test" }),
  ];
  it("research cohort: first checks only, reposts merged, founder tests excluded", () => {
    const l = buildLedger(rows, { cohort: "research" });
    expect([l.promotions, l.repostsCollapsed, l.rechecksExcluded, l.claims]).toEqual([2, 1, 1, 4]);
    expect(l.totals).toEqual({ supported: 1, contradicted: 2, cant_verify: 1 });
    expect(l.contradictedOfDecided).toMatchObject({ k: 2, n: 3 });
    expect(l.coverage).toMatchObject({ k: 3, n: 3 }); // "other" is not a factual claim
    expect(l.medianHolderShortfallPct).toBe(50);
    expect(l.cantReasons).toEqual([{ reason: "OUT_OF_SCOPE", n: 1 }]);
  });
  it("cohorts are separate; 'all' includes founder tests", () => {
    expect(buildLedger(rows, { cohort: "founder" }).promotions).toBe(1);
    expect(buildLedger(rows, { cohort: "all" }).promotions).toBe(3);
  });
  it("includeRechecks counts rechecks as their own units", () => { expect(buildLedger(rows, { cohort: "research", includeRechecks: true }).promotions).toBe(3); });
  it("filters by date and type", () => {
    // the original is outside the window, so its later repost is the first occurrence inside it
    expect(buildLedger(rows, { cohort: "research", from: "2026-12-02T00:00:00Z" }).promotions).toBe(2);
    expect(buildLedger(rows, { cohort: "research", type: "dev_holding" }).claims).toBe(1);
  });
  it("distinct tokens and truncation flag", () => {
    expect(buildLedger(rows, { cohort: "research" }).distinctTokens).toBe(1);
    expect(buildLedger(rows, {}, 5000).truncated).toBe(true);
  });
  it("Wilson interval: known value and n=0", () => {
    const [lo, hi] = wilson(2, 3)!; expect(lo).toBeCloseTo(0.208, 2); expect(hi).toBeCloseTo(0.939, 2);
    expect(wilson(0, 0)).toBeNull();
  });
  it("empty", () => { expect(buildLedger([], { cohort: "research" })).toMatchObject({ promotions: 0, claims: 0, medianHolderShortfallPct: null }); });
});

describe("new Coingecko fields (documented shapes)", () => {
  it("token info: name, symbol, https image, distribution", () => {
    const i = parseInfo({ data: { attributes: { name: "Wojak", symbol: "WOJAK", image_url: "https://x/y.png", holders: { count: 19901, distribution_percentage: { top_10: "32.9547", "11_20": "7.1417", "21_40": "9.5026", rest: "50.401" } } } } });
    expect(i).toMatchObject({ name: "Wojak", symbol: "WOJAK", imageUrl: "https://x/y.png", holdersCount: 19901, distribution: { top10: 32.9547, d11_20: 7.1417, d21_40: 9.5026, rest: 50.401 } });
    expect(parseInfo({ data: { attributes: { image_url: "javascript:alert(1)" } } })?.imageUrl).toBeNull();
  });
  it("pool market fields", () => {
    expect(parsePool({ data: { attributes: { base_token_price_usd: "0.00006785", fdv_usd: "67858.2", market_cap_usd: null, volume_usd: { h24: "1200.5" }, price_change_percentage: { h24: "-3.2" }, reserve_in_usd: "13843.8" } } }))
      .toMatchObject({ priceUsd: 0.00006785, fdvUsd: 67858.2, marketCapUsd: null, volume24hUsd: 1200.5, priceChange24hPct: -3.2, reserveUsd: 13843.8 });
  });
  it("ohlcv closes sorted oldest first", () => {
    expect(parseOhlcv({ data: { attributes: { ohlcv_list: [[200, 1, 1, 1, 2.5, 9], [100, 1, 1, 1, 1.5, 9]] } } })?.candles).toEqual([[100, 1.5], [200, 2.5]]);
  });
});
