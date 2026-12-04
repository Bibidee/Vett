import type { Card } from "./card";
import type { ClaimType, VerdictKind } from "./types";

export const LEDGER_MIN = 20; // below this many checks the page says "early data" (UI-05)
const TYPES: ClaimType[] = ["liquidity_locked", "liquidity_burned", "liquidity_permanent", "liquidity_lock_duration", "liquidity_no_removal", "dev_holding", "authority_revoked", "holder_count", "top10_share", "other"];
export const TYPE_LABEL: Record<ClaimType, string> = {
  liquidity_locked: "“LP X% locked”", liquidity_burned: "“LP burned”", liquidity_permanent: "“LP locked forever”", liquidity_lock_duration: "“LP locked for N days”", liquidity_no_removal: "“No LP removed”", dev_holding: "“Dev holds X%”", authority_revoked: "“Mint / freeze renounced”",
  holder_count: "“N+ holders”", top10_share: "“Top 10 hold < P%”", other: "Off-chain & hype (listings, 100x…)",
};
type Counts = Record<VerdictKind, number>;
const zero = (): Counts => ({ supported: 0, contradicted: 0, cant_verify: 0 });

export interface Gap { checkId: string; claimed: number; actual: number }
export interface Ledger {
  checks: number; claims: number; totals: Counts; from: string | null; to: string | null;
  byType: { type: ClaimType; label: string; n: number; counts: Counts }[];
  cantReasons: { reason: string; n: number }[];
  holderGaps: Gap[]; devGaps: Gap[];
  medianHolderShortfallPct: number | null; // among contradicted holder claims: how far below the claim the real count was
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Aggregates stored, hashed cards. Pure: no I/O, no clock. */
export function buildLedger(cards: Card[]): Ledger {
  const totals = zero(); const by = new Map<ClaimType, Counts>(TYPES.map((t) => [t, zero()]));
  const reasons = new Map<string, number>(); const holderGaps: Gap[] = []; const devGaps: Gap[] = [];
  let from: string | null = null, to: string | null = null, claims = 0;
  for (const c of cards) {
    if (!from || c.checkedAt < from) from = c.checkedAt; if (!to || c.checkedAt > to) to = c.checkedAt;
    for (const x of c.claims) {
      claims++; totals[x.verdict]++; by.get(x.type)![x.verdict]++;
      if (x.verdict === "cant_verify") reasons.set(x.reason, (reasons.get(x.reason) ?? 0) + 1);
      const a = (x.actual ?? {}) as Record<string, unknown>;
      if (x.type === "holder_count" && x.verdict !== "cant_verify" && typeof a.holdersCount === "number" && x.value) holderGaps.push({ checkId: c.checkId, claimed: x.value, actual: a.holdersCount });
      if (x.type === "dev_holding" && x.verdict !== "cant_verify" && typeof a.developerHoldingPct === "number" && x.value !== null) devGaps.push({ checkId: c.checkId, claimed: x.value, actual: a.developerHoldingPct });
    }
  }
  const short = holderGaps.filter((g) => g.actual < g.claimed).map((g) => (1 - g.actual / g.claimed) * 100);
  return {
    checks: cards.length, claims, totals, from, to,
    byType: TYPES.map((t) => { const counts = by.get(t)!; return { type: t, label: TYPE_LABEL[t], n: counts.supported + counts.contradicted + counts.cant_verify, counts }; }).filter((r) => r.n > 0).sort((a, b) => b.n - a.n),
    cantReasons: [...reasons].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    holderGaps, devGaps, medianHolderShortfallPct: median(short),
  };
}
