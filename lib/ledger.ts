import type { ClaimType, VerdictKind } from "./types";
import type { LedgerRow, SourceKind } from "./store";

export const LEDGER_MIN = 20; // below this many promotions the page says "early data" (UI-05)
export const LEDGER_SCAN_LIMIT = 5000;
const TYPES: ClaimType[] = ["liquidity_locked", "liquidity_burned", "liquidity_permanent", "liquidity_lock_duration", "liquidity_no_removal", "dev_holding", "authority_revoked", "holder_count", "top10_share", "market_cap", "token_age", "graduated", "other"];
export const TYPE_LABEL: Record<ClaimType, string> = {
  liquidity_locked: "“LP X% locked”", liquidity_burned: "“LP burned”", liquidity_permanent: "“LP locked forever”", liquidity_lock_duration: "“LP locked for N days”", liquidity_no_removal: "“No LP removed”",
  market_cap: "“Market cap is $X”", token_age: "“Launched N hours ago”", graduated: "“Graduated / migrated”",
  dev_holding: "“Dev holds X%”", authority_revoked: "“Mint / freeze renounced”", holder_count: "“N+ holders”", top10_share: "“Top 10 hold < P%”", other: "Off-chain & hype (listings, 100x…)",
};

/** Which promotions a statistic is about. Research = independently collected public promotions only. */
export const COHORTS = {
  research: { label: "Collected public promotions", kinds: ["collected_public"] },
  users: { label: "User submissions", kinds: ["user_web", "user_telegram"] },
  founder: { label: "Builder tests & demos", kinds: ["founder_test", "demo", "synthetic"] },
  legacy: { label: "Before provenance tracking (unclassified)", kinds: ["legacy_unclassified"] },
  all: { label: "Everything public", kinds: ["collected_public", "user_web", "user_telegram", "founder_test", "demo", "synthetic", "legacy_unclassified"] },
} as const satisfies Record<string, { label: string; kinds: SourceKind[] }>;
export type Cohort = keyof typeof COHORTS;

type Counts = Record<VerdictKind, number>;
const zero = (): Counts => ({ supported: 0, contradicted: 0, cant_verify: 0 });

/** Wilson score interval (95%) for k successes in n trials. Assumes independent draws; see METHODOLOGY.md. */
export function wilson(k: number, n: number, z = 1.96): [number, number] | null {
  if (n === 0) return null;
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

export interface Rate { k: number; n: number; pct: number | null; ci95: [number, number] | null }
const rate = (k: number, n: number): Rate => ({ k, n, pct: n ? (k / n) * 100 : null, ci95: wilson(k, n) });

export interface Gap { checkId: string; claimed: number; actual: number }
export interface LedgerOptions { cohort?: Cohort; from?: string; to?: string; type?: ClaimType; rulesVersion?: string; includeRechecks?: boolean }
export interface Ledger {
  cohort: Cohort; options: LedgerOptions;
  promotions: number; distinctTokens: number; checksConsidered: number; repostsCollapsed: number; rechecksExcluded: number;
  claims: number; totals: Counts; from: string | null; to: string | null;
  coverage: Rate;                  // decided / all factual (non-"other") claims
  contradictedOfDecided: Rate;     // contradicted / (supported + contradicted)
  contradictedOfFactual: Rate;     // contradicted / all factual claims
  byType: { type: ClaimType; label: string; n: number; counts: Counts; contradictedOfDecided: Rate }[];
  cantReasons: { reason: string; n: number }[];
  holderGaps: Gap[]; devGaps: Gap[];
  medianHolderShortfallPct: number | null;
  truncated: boolean;
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Pure aggregation over stored, hashed cards. One statistic unit = one promotion's FIRST check (rechecks excluded unless
 * asked), and near-identical reposts (same normalised text + token) count once (A-22).
 */
export function buildLedger(rows: LedgerRow[], o: LedgerOptions = {}, scanned = rows.length): Ledger {
  const cohort: Cohort = o.cohort ?? "all";
  const kinds = new Set<string>(COHORTS[cohort].kinds);
  const inScope = rows.filter((r) => kinds.has(r.sourceKind) && (!o.from || r.createdAt >= o.from) && (!o.to || r.createdAt <= o.to) && (!o.rulesVersion || r.card.rulesVersion === o.rulesVersion));
  const rechecks = inScope.filter((r) => r.kind === "recheck");
  const pool = o.includeRechecks ? inScope : inScope.filter((r) => r.kind === "initial");
  // earliest check per normalised fingerprint
  const byFp = new Map<string, LedgerRow>();
  for (const r of [...pool].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) if (!byFp.has(r.normFingerprint)) byFp.set(r.normFingerprint, r);
  const units = [...byFp.values()];

  const totals = zero(); const by = new Map<ClaimType, Counts>(TYPES.map((t) => [t, zero()]));
  const reasons = new Map<string, number>(); const holderGaps: Gap[] = []; const devGaps: Gap[] = [];
  let from: string | null = null, to: string | null = null, claims = 0;
  for (const u of units) {
    const c = u.card;
    if (!from || c.checkedAt < from) from = c.checkedAt; if (!to || c.checkedAt > to) to = c.checkedAt;
    for (const x of c.claims) {
      if (o.type && x.type !== o.type) continue;
      const t = (TYPES as string[]).includes(x.type) ? x.type : "other";
      claims++; totals[x.verdict]++; by.get(t)![x.verdict]++;
      if (x.verdict === "cant_verify") reasons.set(x.reason, (reasons.get(x.reason) ?? 0) + 1);
      const a = (x.actual ?? {}) as Record<string, unknown>;
      if (x.type === "holder_count" && x.verdict !== "cant_verify" && typeof a.holdersCount === "number" && x.value) holderGaps.push({ checkId: c.checkId, claimed: x.value, actual: a.holdersCount });
      if (x.type === "dev_holding" && x.verdict !== "cant_verify" && typeof a.developerHoldingPct === "number" && x.value !== null) devGaps.push({ checkId: c.checkId, claimed: x.value, actual: a.developerHoldingPct });
    }
  }
  const other = by.get("other")!;
  const factual = claims - (other.supported + other.contradicted + other.cant_verify);
  const decided = totals.supported + totals.contradicted;
  const short = holderGaps.filter((g) => g.actual < g.claimed).map((g) => (1 - g.actual / g.claimed) * 100);
  return {
    cohort, options: o,
    promotions: units.length, distinctTokens: new Set(units.map((u) => u.card.token)).size, checksConsidered: pool.length,
    repostsCollapsed: pool.length - units.length, rechecksExcluded: o.includeRechecks ? 0 : rechecks.length,
    claims, totals, from, to,
    coverage: rate(decided, factual), contradictedOfDecided: rate(totals.contradicted, decided), contradictedOfFactual: rate(totals.contradicted, factual),
    byType: TYPES.map((t) => { const counts = by.get(t)!; const n = counts.supported + counts.contradicted + counts.cant_verify; return { type: t, label: TYPE_LABEL[t], n, counts, contradictedOfDecided: rate(counts.contradicted, counts.supported + counts.contradicted) }; })
      .filter((r) => r.n > 0).sort((a, b) => b.n - a.n),
    cantReasons: [...reasons].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    holderGaps, devGaps, medianHolderShortfallPct: median(short),
    truncated: scanned >= LEDGER_SCAN_LIMIT,
  };
}
