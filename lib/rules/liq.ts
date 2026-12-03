import type { Claim, EvidenceSet, RuleResult } from "../types";
import { cant, fmt, noPool, ref, unavailable } from "./util";

const ID = "R-LIQ";
export function applyLiq(_c: Claim, e: EvidenceSet): RuleResult {
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "pool", e.pool); if (un) return un;
  if (e.pool.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Pool data unavailable.");
  const { lockedLiquidityPct: locked, reserveUsd } = e.pool.data;
  const evidence = [...ref("pool", e.pool), ...ref("liquidity_events", e.liq)];

  let removedUsd = 0, removeCount = 0;
  const haveEvents = e.liq.state === "ok";
  if (e.liq.state === "ok") {
    for (const ev of e.liq.data.events) if (ev.kind === "remove") { removedUsd += ev.volumeUsd; removeCount++; }
  }
  const removedShare = haveEvents && reserveUsd && reserveUsd > 0 ? (removedUsd / reserveUsd) * 100 : null;
  const actual = { lockedLiquidityPct: locked, removeEvents: haveEvents ? removeCount : null, removedUsd: haveEvents ? removedUsd : null, removedSharePct: removedShare };

  // Contradicted only on positive evidence.
  if (locked !== null && locked <= 50)
    return { verdict: "contradicted", actual, ruleId: ID, reason: "LOCKED_LOW", explanation: `Data shows ${fmt(locked)}% of liquidity locked.`, evidence };
  if (removedShare !== null && removedShare >= 10)
    return { verdict: "contradicted", actual, ruleId: ID, reason: "REMOVALS", explanation: `Data shows liquidity removals of about ${fmt(removedShare)}% of current pool reserve.`, evidence };

  if (locked === null) return cant(ID, "FIELD_MISSING", "Locked-liquidity data was not returned for this pool.", evidence, actual);
  if (locked < 95) return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(locked)}% locked, between the rule thresholds.`, evidence, actual);
  // Supported needs the removals check; without events data "no removals" can never be assumed.
  if (!haveEvents) return cant(ID, "NO_REMOVAL_DATA", `Data shows ${fmt(locked)}% locked; liquidity events are not available for this pool, so removals are unchecked.`, evidence, actual);
  if (removeCount > 0) return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(locked)}% locked and ${removeCount} removal event(s) below the contradiction threshold.`, evidence, actual);
  return { verdict: "supported", actual, ruleId: ID, reason: "OK", explanation: `Data shows ${fmt(locked)}% locked and no removal events returned.`, evidence };
}
