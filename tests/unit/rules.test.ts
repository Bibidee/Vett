import { describe, expect, it } from "vitest";
import { apply as applyRule } from "@/lib/rules";
import type { Claim, EvidenceSet, InfoData, LiqEvent, PoolData } from "@/lib/types";

// Rule logic is tested with every type enabled; the X1 gate is tested separately.
const apply = (c: Claim, e: EvidenceSet) => applyRule(c, e, new Set());
const NOW = "2026-12-03T12:00:00Z";
const ok = <T,>(data: T, path = "/x") => ({ state: "ok" as const, data, path, httpStatus: 200, fetchedAt: NOW });
const info = (p: Partial<InfoData> = {}): InfoData => ({ name: null, symbol: null, imageUrl: null, distribution: null, developerAddress: "Dev1", developerHoldingPct: 0, holdersCount: 1000, top10Pct: 20, holdersUpdatedAt: "2026-12-03T06:00:00Z", ...p });
const pool = (p: Partial<PoolData> = {}): PoolData => ({ lockedLiquidityPct: 100, reserveUsd: 100000, dex: "pumpswap", ...p });
function ev(o: { info?: Partial<InfoData>; pool?: Partial<PoolData>; events?: LiqEvent[] | null; mint?: string | null; freeze?: string | null } = {}): EvidenceSet {
  return {
    now: NOW, noPool: false, info: ok(info(o.info)), pool: ok(pool(o.pool)),
    liq: o.events === null ? { state: "skipped" } : ok({ events: o.events ?? [] }),
    authority: ok({ mint: o.mint ?? null, freeze: o.freeze ?? null }),
  };
}
const claim = (c: Partial<Claim> & Pick<Claim, "type">): Claim => ({ operator: null, value: null, unit: null, authority: null, span: "s", ...c });

describe("R-DEV boundaries (±0.5 / 2 pp)", () => {
  const c = claim({ type: "dev_holding", operator: "<=", value: 0, unit: "pct" });
  const v = (h: number) => apply(c, ev({ info: { developerHoldingPct: h } })).verdict;
  it("supported up to X+0.5", () => { expect(v(0)).toBe("supported"); expect(v(0.5)).toBe("supported"); });
  it("cant_verify in the band", () => { expect(v(0.51)).toBe("cant_verify"); expect(v(1.99)).toBe("cant_verify"); });
  it("contradicted from X+2", () => { expect(v(2)).toBe("contradicted"); });
  it("31% vs ≤0% is Contradicted with actual 31", () => {
    const r = apply(c, ev({ info: { developerHoldingPct: 31 } }));
    expect(r.verdict).toBe("contradicted");
    expect(r.actual?.developerHoldingPct).toBe(31);
  });
  it("missing address or holding is cant_verify", () => {
    expect(apply(c, ev({ info: { developerAddress: null } })).verdict).toBe("cant_verify");
    expect(apply(c, ev({ info: { developerHoldingPct: null } })).verdict).toBe("cant_verify");
  });
});

describe("R-HOLD boundaries (N, 0.8N, 24h)", () => {
  const c = claim({ type: "holder_count", operator: ">=", value: 5000, unit: "count" });
  const v = (n: number, upd = "2026-12-03T06:00:00Z") => apply(c, ev({ info: { holdersCount: n, holdersUpdatedAt: upd } })).verdict;
  it("supported at N", () => { expect(v(5000)).toBe("supported"); });
  it("cant_verify between 0.8N and N", () => { expect(v(4999)).toBe("cant_verify"); expect(v(4000)).toBe("cant_verify"); });
  it("contradicted below 0.8N when fresh", () => { expect(v(3999)).toBe("contradicted"); });
  it("stale data (>=24h) never contradicts", () => { expect(v(100, "2026-12-02T11:00:00Z")).toBe("cant_verify"); });
  it("undated data never contradicts", () => { expect(v(100, "")).toBe("cant_verify"); });
});

describe("R-TOP10 boundaries (P, P+5, 24h)", () => {
  const c = claim({ type: "top10_share", operator: "<=", value: 30, unit: "pct" });
  const v = (t: number, upd = "2026-12-03T06:00:00Z") => apply(c, ev({ info: { top10Pct: t, holdersUpdatedAt: upd } })).verdict;
  it("supported at P", () => { expect(v(30)).toBe("supported"); });
  it("cant_verify within 5pp", () => { expect(v(30.01)).toBe("cant_verify"); expect(v(34.99)).toBe("cant_verify"); });
  it("contradicted at P+5 when fresh", () => { expect(v(35)).toBe("contradicted"); });
  it("stale never contradicts", () => { expect(v(60, "2026-12-01T00:00:00Z")).toBe("cant_verify"); });
});

describe("R-LIQ", () => {
  const c = claim({ type: "liquidity_locked", operator: ">=", value: 100, unit: "pct" });
  const rm = (usd: number): LiqEvent => ({ kind: "remove", volumeUsd: usd, at: NOW });
  it("supported: locked>=95 and no removals", () => { expect(apply(c, ev({ pool: { lockedLiquidityPct: 95 } })).verdict).toBe("supported"); });
  it("94.99 is cant_verify", () => { expect(apply(c, ev({ pool: { lockedLiquidityPct: 94.99 } })).verdict).toBe("cant_verify"); });
  it("locked<=50 contradicted, 50.01 not", () => {
    expect(apply(c, ev({ pool: { lockedLiquidityPct: 50 } })).verdict).toBe("contradicted");
    expect(apply(c, ev({ pool: { lockedLiquidityPct: 50.01 } })).verdict).toBe("cant_verify");
  });
  it("removals >=10% of reserve contradict even if locked is high", () => {
    expect(apply(c, ev({ events: [rm(10000)] })).verdict).toBe("contradicted");
    expect(apply(c, ev({ events: [rm(9999)] })).verdict).toBe("cant_verify");
  });
  it("locked null is cant_verify", () => { expect(apply(c, ev({ pool: { lockedLiquidityPct: null } })).verdict).toBe("cant_verify"); });
  it("other DEX: locked alone can never be Supported", () => {
    const r = apply(c, ev({ events: null }));
    expect(r.verdict).toBe("cant_verify");
    expect(r.reason).toBe("NO_REMOVAL_DATA");
  });
  it("other DEX: locked<=50 can still contradict", () => { expect(apply(c, ev({ events: null, pool: { lockedLiquidityPct: 10 } })).verdict).toBe("contradicted"); });
});

describe("R-AUTH", () => {
  const c = (a: Claim["authority"]) => claim({ type: "authority_revoked", authority: a, operator: "is", unit: "bool" });
  it("null authorities support", () => { expect(apply(c("both"), ev()).verdict).toBe("supported"); });
  it("set mint contradicts mint/both, not freeze-only", () => {
    expect(apply(c("mint"), ev({ mint: "X" })).verdict).toBe("contradicted");
    expect(apply(c("both"), ev({ mint: "X" })).verdict).toBe("contradicted");
    expect(apply(c("freeze"), ev({ mint: "X" })).verdict).toBe("supported");
  });
});

describe("INV-02 and scope", () => {
  const types: Claim["type"][] = ["liquidity_locked", "dev_holding", "authority_revoked", "holder_count", "top10_share"];
  const base = (t: Claim["type"]) => claim({ type: t, operator: t === "dev_holding" || t === "top10_share" ? "<=" : ">=", value: 10, authority: "both" });
  it("any unavailable slot only yields cant_verify", () => {
    const dead = { state: "unavailable" as const, reason: "HTTP_429" };
    for (const t of types) {
      const e: EvidenceSet = { now: NOW, noPool: false, info: dead, pool: dead, liq: dead, authority: dead };
      expect(apply(base(t), e).verdict).toBe("cant_verify");
    }
  });
  it("NO_POOL never contradicts", () => {
    for (const t of ["liquidity_locked", "dev_holding", "holder_count", "top10_share"] as const) {
      const r = apply(base(t), { ...ev(), noPool: true });
      expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("NO_POOL");
    }
  });
  it("other -> OUT_OF_SCOPE", () => {
    const r = apply(claim({ type: "other", span: "CEX listing next week" }), ev());
    expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("OUT_OF_SCOPE");
  });
  it("a rule that throws becomes RULE_ERROR / cant_verify", () => {
    const bad = { ...ev(), info: null } as unknown as EvidenceSet;
    const r = apply(base("dev_holding"), bad);
    expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("RULE_ERROR");
  });
  it("no explanation contains scam/rug (INV-03)", () => {
    for (const t of types) expect(JSON.stringify(apply(base(t), ev()))).not.toMatch(/scam|rug/i);
  });
});

describe("X1 gate", () => {
  it("dev_holding is on by default (X1b pass)", () => {
    expect(applyRule(claim({ type: "dev_holding", operator: "<=", value: 0 }), ev({ info: { developerHoldingPct: 31 } })).verdict).toBe("contradicted");
  });
  it("a disabled type is Can't verify TYPE_DISABLED", () => {
    const r = applyRule(claim({ type: "dev_holding", operator: "<=", value: 0 }), ev({ info: { developerHoldingPct: 31 } }), new Set(["dev_holding"]));
    expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("TYPE_DISABLED");
  });
});
