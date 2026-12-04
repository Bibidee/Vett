import { describe, expect, it } from "vitest";
import { buildLedger } from "@/lib/ledger";
import { parseInfo, parseOhlcv, parsePool } from "@/lib/evidence/coingecko";
import type { Card } from "@/lib/card";

const claim = (type: string, verdict: string, value: number | null, actual: Record<string, unknown> | null, reason = "OK") =>
  ({ type, span: "s", operator: null, value, unit: null, authority: null, verdict, actual, rule: "R", reason, explanation: "", evidence: [] });
const card = (id: string, at: string, claims: ReturnType<typeof claim>[]) => ({ v: 1, checkId: id, token: "T", pool: null, dex: null, rulesVersion: "1.0.0", extractor: "x", text: "t", checkedAt: at, claims }) as unknown as Card;

describe("Shill Ledger aggregation", () => {
  it("counts by type and verdict, holder shortfall, reasons", () => {
    const l = buildLedger([
      card("a", "2026-12-01T00:00:00Z", [claim("holder_count", "contradicted", 5000, { holdersCount: 2500 }), claim("other", "cant_verify", null, null, "OUT_OF_SCOPE")]),
      card("b", "2026-12-03T00:00:00Z", [claim("holder_count", "supported", 1000, { holdersCount: 4000 }), claim("dev_holding", "contradicted", 0, { developerHoldingPct: 31 })]),
    ]);
    expect(l.checks).toBe(2); expect(l.claims).toBe(4);
    expect(l.totals).toEqual({ supported: 1, contradicted: 2, cant_verify: 1 });
    expect(l.byType[0]).toMatchObject({ type: "holder_count", n: 2 });
    expect(l.medianHolderShortfallPct).toBe(50);
    expect(l.devGaps).toEqual([{ checkId: "b", claimed: 0, actual: 31 }]);
    expect(l.cantReasons).toEqual([{ reason: "OUT_OF_SCOPE", n: 1 }]);
    expect([l.from, l.to]).toEqual(["2026-12-01T00:00:00Z", "2026-12-03T00:00:00Z"]);
  });
  it("empty", () => { expect(buildLedger([])).toMatchObject({ checks: 0, claims: 0, medianHolderShortfallPct: null }); });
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
