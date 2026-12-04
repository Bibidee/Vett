export const CLAIM_TYPES = ["liquidity_locked", "dev_holding", "authority_revoked", "holder_count", "top10_share", "other"] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];
export type Operator = ">=" | "<=" | "=" | "is";
export type Unit = "pct" | "count" | "bool";
export type Authority = "mint" | "freeze" | "both";

export interface Claim {
  type: ClaimType;
  operator: Operator | null;
  value: number | null;
  unit: Unit | null;
  authority: Authority | null;
  span: string;
}

export type VerdictKind = "supported" | "contradicted" | "cant_verify";

/** One fetched evidence slot. `unavailable` always leads to Can't verify (INV-02). */
export type Slot<T> =
  | { state: "ok"; data: T; path: string; httpStatus: number; fetchedAt: string }
  | { state: "unavailable"; reason: string; path?: string; httpStatus?: number; fetchedAt?: string };

export interface Distribution { top10: number | null; d11_20: number | null; d21_40: number | null; rest: number | null }
export interface InfoData {
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  distribution: Distribution | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  holdersCount: number | null;
  top10Pct: number | null;
  holdersUpdatedAt: string | null;
}
export interface PoolData {
  lockedLiquidityPct: number | null; reserveUsd: number | null; dex: string | null;
  priceUsd?: number | null; fdvUsd?: number | null; marketCapUsd?: number | null; volume24hUsd?: number | null; priceChange24hPct?: number | null;
}
/** Price history for context only (never used by a rule): [unix seconds, close USD], oldest first. */
export interface ChartData { candles: [number, number][]; timeframe: string }
export interface LiqEvent { kind: "add" | "remove"; volumeUsd: number; at: string }
export interface LiqData { events: LiqEvent[] }
export interface AuthorityData { mint: string | null; freeze: string | null }

export interface EvidenceSet {
  now: string; // ISO; rules never read the clock themselves
  noPool: boolean;
  info: Slot<InfoData>;
  pool: Slot<PoolData>;
  /** `skipped` when the pool DEX isn't PumpSwap / Meteora DAMM v2 (E6 returns 400 there). */
  liq: Slot<LiqData> | { state: "skipped" };
  authority: Slot<AuthorityData>;
  /** Optional context, not evidence: shown on the card, never read by a rule. */
  chart?: Slot<ChartData>;
}

export interface EvidenceRef { key: string; path: string; fetchedAt: string | null; httpStatus: number | null }

export interface RuleResult {
  verdict: VerdictKind;
  actual: Record<string, unknown> | null;
  ruleId: string;
  reason: string; // machine code, e.g. NO_POOL
  explanation: string; // one line, data-only wording (INV-03)
  evidence: EvidenceRef[];
}
