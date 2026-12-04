import { describe, expect, it } from "vitest";
import { apply as applyRule } from "@/lib/rules";
import type { AuthorityData, Claim, EvidenceSet, InfoData, LiqEvent, PoolData } from "@/lib/types";

// Rule logic is tested with every type enabled.
const apply = (c: Claim, e: EvidenceSet) => applyRule(c, e, new Set());
const NOW = "2026-12-04T12:00:00Z";
const ok = <T,>(data: T, path = "/x") => ({ state: "ok" as const, data, path, httpStatus: 200, fetchedAt: NOW });
const info = (p: Partial<InfoData> = {}): InfoData => ({ name: "Tok", symbol: "TOK", imageUrl: null, distribution: null, developerAddress: "Dev1", developerHoldingPct: 0, holdersCount: 1000, top10Pct: 20, holdersUpdatedAt: "2026-12-04T06:00:00Z", ...p });
const pool = (p: Partial<PoolData> = {}): PoolData => ({ lockedLiquidityPct: 100, reserveUsd: 100000, dex: "pumpswap", mainPoolShare: 1, listedPools: 1, listedComplete: true, createdAt: "2026-11-01T00:00:00Z", ...p });
const auth = (p: Partial<AuthorityData> = {}): AuthorityData => ({ mint: null, freeze: null, mintState: { state: "null" }, freezeState: { state: "null" }, program: "spl-token", extensions: [], ...p });
function ev(o: { info?: Partial<InfoData>; pool?: Partial<PoolData>; events?: LiqEvent[] | null; complete?: boolean; auth?: Partial<AuthorityData> } = {}): EvidenceSet {
  return {
    now: NOW, noPool: false, info: ok(info(o.info)), pool: ok(pool(o.pool)),
    liq: o.events === null ? { state: "skipped" } : ok({ events: o.events ?? [], complete: o.complete ?? true }),
    authority: ok(auth(o.auth)),
  };
}
const claim = (c: Partial<Claim> & Pick<Claim, "type">): Claim => ({ operator: null, value: null, unit: null, authority: null, span: "s", modality: "asserted", negated: false, ...c });
const v = (c: Claim, e = ev()) => apply(c, e).verdict;
const rm = (usd: number, at = "2026-11-20T00:00:00Z"): LiqEvent => ({ kind: "remove", volumeUsd: usd, at });

describe("R-LIQ-LOCK: claim-specific (A-01)", () => {
  const lock = (op: Claim["operator"], value: number) => claim({ type: "liquidity_locked", operator: op, value, unit: "pct" });
  it("directive: 'at least 30% locked' with 40% → Supported", () => { expect(v(lock(">=", 30), ev({ pool: { lockedLiquidityPct: 40 } }))).toBe("supported"); });
  it("directive: '100% locked' with 40% → Contradicted", () => { expect(v(lock("=", 100), ev({ pool: { lockedLiquidityPct: 40 } }))).toBe("contradicted"); });
  it("≥ bound: pad 0.5 pp, gap 5 pp", () => {
    expect(v(lock(">=", 95), ev({ pool: { lockedLiquidityPct: 94.5 } }))).toBe("supported");
    expect(v(lock(">=", 95), ev({ pool: { lockedLiquidityPct: 94.49 } }))).toBe("cant_verify");
    expect(v(lock(">=", 95), ev({ pool: { lockedLiquidityPct: 90 } }))).toBe("contradicted");
  });
  it("= 100: ±1 pp supports, ≥ 5 pp away contradicts", () => {
    expect(v(lock("=", 100), ev({ pool: { lockedLiquidityPct: 99 } }))).toBe("supported");
    expect(v(lock("=", 100), ev({ pool: { lockedLiquidityPct: 97 } }))).toBe("cant_verify");
    expect(v(lock("=", 100), ev({ pool: { lockedLiquidityPct: 95 } }))).toBe("contradicted");
  });
  it("'at most 10% locked' upper bound", () => { expect(v(lock("<=", 10), ev({ pool: { lockedLiquidityPct: 40 } }))).toBe("contradicted"); });
  it("drained pool (reserve < $1,000) → Can't verify even at 100% (A-03)", () => {
    const r = apply(lock(">=", 95), ev({ pool: { lockedLiquidityPct: 100, reserveUsd: 0.000001 } }));
    expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("POOL_EMPTY_OR_UNKNOWN");
  });
  it("removal in the last 48 h → Can't verify", () => { expect(apply(lock(">=", 95), ev({ events: [rm(5000, "2026-12-03T20:00:00Z")] })).reason).toBe("STALE_VS_RECENT_REMOVAL"); });
  it("older removal does not by itself contradict a present lock", () => { expect(v(lock(">=", 95), ev({ events: [rm(5000, "2026-11-01T00:00:00Z")] }))).toBe("supported"); });
  it("exact scope, multi-pool: 60% share at 100% locked → interval [60,100] straddles ≥95 → Can't verify", () => {
    expect(apply(lock(">=", 95), ev({ pool: { mainPoolShare: 0.6, listedPools: 3 } })).reason).toBe("SCOPE_UNRESOLVED");
  });
  it("exact scope, multi-pool: 60% share at 10% locked → interval [6,46] → '≥95 locked' Contradicted", () => {
    const r = apply(lock(">=", 95), ev({ pool: { mainPoolShare: 0.6, lockedLiquidityPct: 10, listedPools: 3 } }));
    expect(r.verdict).toBe("contradicted"); expect(r.actual).toMatchObject({ tokenWideLockedMinPct: 6, tokenWideLockedMaxPct: 46 });
  });
  it("exact scope, multi-pool: 99.6% share at 100% → interval [99.6,100] → '≥95' Supported", () => {
    expect(v(lock(">=", 95), ev({ pool: { mainPoolShare: 0.996, listedPools: 2 } }))).toBe("supported");
  });
  it("a share ≥ 50% is NOT enough on its own: 80% share at 100% → [80,100] → '= 100%' Can't verify", () => {
    expect(v(lock("=", 100), ev({ pool: { mainPoolShare: 0.8, listedPools: 2 } }))).toBe("cant_verify");
  });
  it("pool list possibly incomplete (full page) → SCOPE_UNKNOWN", () => {
    expect(apply(lock(">=", 95), ev({ pool: { listedComplete: false, listedPools: 20 } })).reason).toBe("SCOPE_UNKNOWN");
  });
  it("null locked → Can't verify; limitations always attached", () => {
    expect(v(lock(">=", 95), ev({ pool: { lockedLiquidityPct: null } }))).toBe("cant_verify");
    expect(apply(lock(">=", 95), ev()).limitations?.join(" ")).toMatch(/not proof that LP tokens were burned/);
  });
});

describe("Liquidity burned / permanent / duration / no-removal (A-02, A-11)", () => {
  it("burned is never decided, even at 100% locked", () => {
    const r = apply(claim({ type: "liquidity_burned" }), ev());
    expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("BURN_NOT_VERIFIABLE");
  });
  it("permanent and duration are never decided", () => {
    expect(apply(claim({ type: "liquidity_permanent" }), ev()).reason).toBe("PERMANENCE_NOT_VERIFIABLE");
    expect(apply(claim({ type: "liquidity_lock_duration", value: 365 }), ev()).reason).toBe("LOCK_DURATION_UNAVAILABLE");
  });
  const nr = claim({ type: "liquidity_no_removal" });
  it("no-removal: any remove event → Contradicted", () => { expect(v(nr, ev({ events: [rm(10)] }))).toBe("contradicted"); });
  it("no-removal: zero events with complete history on a post-May-2026 pool → Supported", () => { expect(v(nr, ev())).toBe("supported"); });
  it("no-removal: incomplete pagination → Can't verify", () => { expect(apply(nr, ev({ complete: false })).reason).toBe("EVIDENCE_INCOMPLETE"); });
  it("no-removal: pool older than event history → Can't verify", () => { expect(apply(nr, ev({ pool: { createdAt: "2025-01-01T00:00:00Z" } })).reason).toBe("HISTORY_BEFORE_COVERAGE"); });
  it("no-removal: unsupported DEX → Can't verify", () => { expect(apply(nr, ev({ events: null })).reason).toBe("UNSUPPORTED_DEX"); });
});

describe("R-DEV: scope and both operator directions (A-07, A-08)", () => {
  const dev = (op: Claim["operator"], value: number, subject: Claim["subject"] = "dev_wallet") => claim({ type: "dev_holding", operator: op, value, unit: "pct", subject });
  it("≈ 0 with 0.5 → Supported; 0.51 band; 2 → Contradicted", () => {
    expect(v(dev("~", 0), ev({ info: { developerHoldingPct: 0.5 } }))).toBe("supported");
    expect(v(dev("~", 0), ev({ info: { developerHoldingPct: 0.51 } }))).toBe("cant_verify");
    expect(v(dev("~", 0), ev({ info: { developerHoldingPct: 2 } }))).toBe("contradicted");
  });
  it("'dev holds more than 2%' with 31% → Supported; with 0% → Contradicted", () => {
    expect(v(dev(">", 2), ev({ info: { developerHoldingPct: 31 } }))).toBe("supported");
    expect(v(dev(">", 2), ev({ info: { developerHoldingPct: 0 } }))).toBe("contradicted");
  });
  it("31% vs ≤ 0% → Contradicted with actual 31", () => {
    const r = apply(dev("<=", 0), ev({ info: { developerHoldingPct: 31 } }));
    expect(r.verdict).toBe("contradicted"); expect(r.actual?.developerHoldingPct).toBe(31);
  });
  it("team / insiders → Can't verify (scope broader than one wallet)", () => {
    expect(apply(dev("<=", 0, "team"), ev()).reason).toBe("SCOPE_BROADER_THAN_EVIDENCE");
    expect(apply(dev("<=", 0, "insiders"), ev()).reason).toBe("SCOPE_BROADER_THAN_EVIDENCE");
  });
  it("missing address or holding → Can't verify", () => {
    expect(v(dev("~", 0), ev({ info: { developerAddress: null } }))).toBe("cant_verify");
    expect(v(dev("~", 0), ev({ info: { developerHoldingPct: null } }))).toBe("cant_verify");
  });
});

describe("R-HOLD / R-TOP10: symmetric freshness (A-09)", () => {
  const hold = (op: Claim["operator"], N: number) => claim({ type: "holder_count", operator: op, value: N, unit: "count" });
  const h = (c: Claim, n: number, upd = "2026-12-04T06:00:00Z") => v(c, ev({ info: { holdersCount: n, holdersUpdatedAt: upd } }));
  it("≥ N: N supports, 0.8N..N band, < 0.8N contradicts", () => {
    expect(h(hold(">=", 5000), 5000)).toBe("supported");
    expect(h(hold(">=", 5000), 4001)).toBe("cant_verify");
    expect(h(hold(">=", 5000), 4000)).toBe("contradicted");
  });
  it("stale data blocks BOTH verdicts", () => {
    expect(h(hold(">=", 5000), 9000, "2026-12-03T11:00:00Z")).toBe("cant_verify");
    expect(h(hold(">=", 5000), 100, "2026-12-03T11:00:00Z")).toBe("cant_verify");
  });
  it("24 h boundary: exactly 24 h is fresh, 24 h + 1 ms is not", () => {
    expect(h(hold(">=", 5000), 9000, "2026-12-03T12:00:00.000Z")).toBe("supported");
    expect(h(hold(">=", 5000), 9000, "2026-12-03T11:59:59.999Z")).toBe("cant_verify");
  });
  it("undated or future-dated → Can't verify", () => {
    expect(h(hold(">=", 5000), 9000, "")).toBe("cant_verify");
    expect(h(hold(">=", 5000), 9000, "2026-12-05T12:00:00Z")).toBe("cant_verify");
  });
  const top = (op: Claim["operator"], P: number) => claim({ type: "top10_share", operator: op, value: P, unit: "pct" });
  it("top 10 < 30%: 29 supports, 30..34.99 band, 35 contradicts; stale blocks both", () => {
    const t = (x: number, upd?: string) => v(top("<", 30), ev({ info: { top10Pct: x, holdersUpdatedAt: upd ?? "2026-12-04T06:00:00Z" } }));
    expect(t(29)).toBe("supported"); expect(t(30)).toBe("cant_verify"); expect(t(35)).toBe("contradicted");
    expect(t(10, "2026-12-01T00:00:00Z")).toBe("cant_verify");
  });
});

describe("R-AUTH: strict states, separate authorities, negation (A-10)", () => {
  const a = (authority: Claim["authority"], negated = false) => claim({ type: "authority_revoked", authority, operator: "is", unit: "bool", negated });
  it("explicit null for both → Supported", () => { expect(v(a("both"))).toBe("supported"); });
  it("missing or malformed field → Can't verify, never 'revoked'", () => {
    expect(apply(a("mint"), ev({ auth: { mintState: { state: "unknown", why: "field absent" } } })).reason).toBe("AUTHORITY_UNKNOWN");
    expect(v(a("both"), ev({ auth: { freezeState: { state: "unknown", why: "malformed value" } } }))).toBe("cant_verify");
  });
  it("set mint contradicts mint/both, not freeze-only", () => {
    const e = ev({ auth: { mintState: { state: "set", key: "K" } } });
    expect(v(a("mint"), e)).toBe("contradicted"); expect(v(a("both"), e)).toBe("contradicted"); expect(v(a("freeze"), e)).toBe("supported");
  });
  it("'mint authority NOT revoked' with authority set → Supported; with null → Contradicted", () => {
    expect(v(a("mint", true), ev({ auth: { mintState: { state: "set", key: "K" } } }))).toBe("supported");
    expect(v(a("mint", true))).toBe("contradicted");
  });
  it("Token-2022 extensions are surfaced as a limitation", () => {
    const r = apply(a("both"), ev({ auth: { program: "token-2022", extensions: ["permanentDelegate"] } }));
    expect(r.limitations?.join(" ")).toMatch(/permanentDelegate/);
  });
});

describe("Non-asserted, ambiguous and other-token claims are never decided (A-04…A-06)", () => {
  const base = claim({ type: "holder_count", operator: ">=", value: 10000, unit: "count" });
  for (const modality of ["question", "future", "hypothetical", "reported"] as const) {
    it(`${modality} → NOT_ASSERTED`, () => { expect(apply({ ...base, modality }, ev({ info: { holdersCount: 10 } })).reason).toBe("NOT_ASSERTED"); });
  }
  it("ambiguous → AMBIGUOUS_CLAIM", () => { expect(apply({ ...base, ambiguity: "x" }, ev()).reason).toBe("AMBIGUOUS_CLAIM"); });
  it("other $TICKER or address in the sentence → OTHER_TOKEN", () => {
    expect(apply({ ...base, tickers: ["BONK"] }, ev()).reason).toBe("OTHER_TOKEN");
    expect(apply({ ...base, tickers: ["TOK"] }, ev({ info: { holdersCount: 20000 } })).verdict).toBe("supported");
    expect(apply({ ...base, otherAddresses: ["X"] }, ev()).reason).toBe("OTHER_TOKEN");
  });
});

describe("INV-02 and scope", () => {
  const types: Claim["type"][] = ["liquidity_locked", "liquidity_no_removal", "dev_holding", "authority_revoked", "holder_count", "top10_share"];
  const base = (t: Claim["type"]) => claim({ type: t, operator: t === "authority_revoked" || t === "liquidity_no_removal" ? "is" : ">=", value: 10, authority: "both", subject: "dev_wallet" });
  it("any unavailable slot only yields Can't verify", () => {
    const dead = { state: "unavailable" as const, reason: "HTTP_429" };
    for (const t of types) expect(apply(base(t), { now: NOW, noPool: false, info: dead, pool: dead, liq: dead, authority: dead }).verdict).toBe("cant_verify");
  });
  it("NO_POOL never contradicts", () => {
    for (const t of ["liquidity_locked", "dev_holding", "holder_count", "top10_share"] as const) {
      const r = apply(base(t), { ...ev(), noPool: true }); expect(r.verdict).toBe("cant_verify"); expect(r.reason).toBe("NO_POOL");
    }
  });
  it("other → OUT_OF_SCOPE; a throwing rule → RULE_ERROR", () => {
    expect(apply(claim({ type: "other" }), ev()).reason).toBe("OUT_OF_SCOPE");
    expect(apply(base("dev_holding"), { ...ev(), info: null } as unknown as EvidenceSet).reason).toBe("RULE_ERROR");
  });
  it("every result carries a code-bound rule version; no 'scam'/'rug' wording (INV-03)", () => {
    for (const t of types) { const r = apply(base(t), ev()); expect(r.ruleVersion).toMatch(/^2\./); expect(JSON.stringify(r)).not.toMatch(/scam|rug/i); }
  });
});
