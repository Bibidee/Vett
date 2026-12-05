/**
 * Claim types (rules v2). Liquidity is split by meaning: a lock percentage is not a burn, and absence of removals is
 * not a permanent lock. Types without reliable evidence still exist so they can be reported as Can't verify instead
 * of being silently dropped.
 */
export const CLAIM_TYPES = [
  "liquidity_locked", "liquidity_burned", "liquidity_permanent", "liquidity_lock_duration", "liquidity_no_removal",
  "dev_holding", "authority_revoked", "holder_count", "top10_share",
  /** rules 2.2.0: market cap / FDV, age of the token's first pool, launchpad graduation. */
  "market_cap", "token_age", "graduated",
  "other",
] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];
/** `~` = approximate. Bare numbers are normalised per type (see METHODOLOGY.md, "Normalisation"). */
export type Operator = ">" | ">=" | "<" | "<=" | "=" | "~" | "is";
export type Unit = "pct" | "count" | "bool" | "days" | "usd" | "hours";
export type Authority = "mint" | "freeze" | "both";
export type Modality = "asserted" | "question" | "future" | "hypothetical" | "reported";
export type Subject = "dev_wallet" | "team" | "insiders";

export interface Claim {
  type: ClaimType;
  operator: Operator | null;
  value: number | null;
  unit: Unit | null;
  authority: Authority | null;
  /** Exact source text and its character offsets in the input. */
  span: string;
  start?: number;
  end?: number;
  /** True when the sentence denies the predicate ("mint authority NOT revoked"). */
  negated?: boolean;
  modality?: Modality;
  subject?: Subject | null;
  /** $TICKERs mentioned in the claim's sentence; checked against the token's symbol. */
  tickers?: string[];
  /** Other Solana addresses in the claim's sentence (a claim about a different token). */
  otherAddresses?: string[];
  /** Set when the extractor or the guard could not interpret the claim reliably. */
  ambiguity?: string | null;
  /** Human-readable normalised proposition, e.g. "Liquidity locked ≥ 95% (unquantified 'locked')". */
  proposition?: string;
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
  /** Upstream holder-data update time (validated ISO, not in the future), or null. */
  holdersUpdatedAt: string | null;
  /** Public self-description from the token listing (research corpus only; never used by a rule). */
  description?: string | null;
}
export interface PoolData {
  lockedLiquidityPct: number | null; reserveUsd: number | null; dex: string | null;
  priceUsd?: number | null; fdvUsd?: number | null; marketCapUsd?: number | null; volume24hUsd?: number | null; priceChange24hPct?: number | null;
  createdAt?: string | null;
  /** Main pool reserve / sum of reserves across the token's listed pools (scope check for token-wide claims). */
  mainPoolShare?: number | null;
  /** Number of pools Coingecko lists for the token, and whether that list is complete (fewer than one full page). */
  listedPools?: number | null;
  listedComplete?: boolean | null;
  listedReserveUsd?: number | null;
  poolAddress?: string | null;
}
/** Price history, oldest first: [unix seconds, close USD]. Context for the card; R-MCAP also reads the window's price range. */
export interface ChartData { candles: [number, number][]; timeframe: string; highMax?: number | null; lowMin?: number | null; fromTs?: number | null; toTs?: number | null }
/** Token-level market data (Coingecko multi-token endpoint). `launchpad` is null when Coingecko reports none. */
export interface MarketData { priceUsd: number | null; marketCapUsd: number | null; fdvUsd: number | null; launchpad: { completed: boolean; graduationPct: number | null; completedAt: string | null; destinationPool: string | null } | null }
/** The token's listed pools: earliest creation time, and whether the list is complete (fewer than one full page). */
export interface ListingData { pools: number; complete: boolean; earliestCreatedAt: string | null; earliestDex?: string | null }
export interface LiqEvent { kind: "add" | "remove"; volumeUsd: number; at: string }
/** `complete` is true only when pagination reached the end (next_cursor null) within the page cap. */
export interface LiqData { events: LiqEvent[]; complete?: boolean; pages?: number }
export type AuthState = { state: "null" } | { state: "set"; key: string } | { state: "unknown"; why: string };
export interface AuthorityData {
  /** v1 shape kept for old cards: null = revoked, string = set. */
  mint: string | null;
  freeze: string | null;
  /** v2: explicit three-way state per authority. */
  mintState?: AuthState;
  freezeState?: AuthState;
  program?: "spl-token" | "token-2022";
  extensions?: string[];
}

export interface EvidenceSet {
  now: string; // ISO; rules never read the clock themselves
  noPool: boolean;
  info: Slot<InfoData>;
  pool: Slot<PoolData>;
  /** `skipped` when the pool DEX isn't PumpSwap / Meteora DAMM v2 (E6 returns 400 there). */
  liq: Slot<LiqData> | { state: "skipped" };
  authority: Slot<AuthorityData>;
  /** Price history: shown on the card; R-MCAP reads its high/low range (never to produce Supported on its own). */
  chart?: Slot<ChartData>;
  market?: Slot<MarketData>;
  listing?: Slot<ListingData>;
}

export interface EvidenceRef { key: string; path: string; fetchedAt: string | null; httpStatus: number | null }

export interface RuleResult {
  verdict: VerdictKind;
  actual: Record<string, unknown> | null;
  ruleId: string;
  /** Version of this rule's logic, bound in code (lib/rules/registry.ts). */
  ruleVersion?: string;
  reason: string; // machine code, e.g. NO_POOL
  explanation: string; // one line, data-only wording (INV-03)
  evidence: EvidenceRef[];
  /** Scope and caveats that apply even to a definitive verdict. */
  limitations?: string[];
}
