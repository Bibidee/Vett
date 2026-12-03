import type { Claim, EvidenceSet, RuleResult } from "../types";
import { HOUR_MS, ageMs, cant, fmt, noPool, ref, unavailable } from "./util";

const ID = "R-TOP10";
export function applyTop10(c: Claim, e: EvidenceSet): RuleResult {
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "info", e.info); if (un) return un;
  if (e.info.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token info unavailable.");
  const evidence = ref("info", e.info);
  if (c.value === null || c.value < 0 || c.value > 100) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable percentage.", evidence);
  if (c.operator === ">=") return cant(ID, "AMBIGUOUS_CLAIM", "Only an upper bound on top-10 share can be checked.", evidence);
  const P = c.value;
  const { top10Pct: t, holdersUpdatedAt } = e.info.data;
  const actual = { top10Pct: t, lastUpdated: holdersUpdatedAt };
  if (t === null) return cant(ID, "FIELD_MISSING", "Top-10 share was not returned for this token.", evidence, actual);
  if (t <= P) return { verdict: "supported", actual, ruleId: ID, reason: "OK", explanation: `Data shows the top 10 holders hold ${fmt(t)}% (claim: ≤ ${fmt(P)}%).`, evidence };
  const age = ageMs(holdersUpdatedAt, e.now);
  if (t >= P + 5 && age !== null && age >= 0 && age < 24 * HOUR_MS)
    return { verdict: "contradicted", actual, ruleId: ID, reason: "SHARE_ABOVE", explanation: `Data shows the top 10 holders hold ${fmt(t)}% (claim: ≤ ${fmt(P)}%).`, evidence };
  if (t >= P + 5) return cant(ID, "STALE_OR_UNDATED", "Holder data is older than 24 h or has no update time, so it is not used to contradict.", evidence, actual);
  return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(t)}%, within 5 points above the claim.`, evidence, actual);
}
