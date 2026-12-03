import type { Claim, EvidenceSet, RuleResult } from "../types";
import { HOUR_MS, ageMs, cant, noPool, ref, unavailable } from "./util";

const ID = "R-HOLD";
export function applyHold(c: Claim, e: EvidenceSet): RuleResult {
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "info", e.info); if (un) return un;
  if (e.info.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token info unavailable.");
  const evidence = ref("info", e.info);
  if (c.value === null || c.value < 0) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable holder count.", evidence);
  if (c.operator === "<=") return cant(ID, "AMBIGUOUS_CLAIM", "Only a lower bound on holder count can be checked.", evidence);
  const N = c.value;
  const { holdersCount: n, holdersUpdatedAt } = e.info.data;
  const actual = { holdersCount: n, lastUpdated: holdersUpdatedAt };
  if (n === null) return cant(ID, "FIELD_MISSING", "Holder count was not returned for this token.", evidence, actual);
  if (n >= N) return { verdict: "supported", actual, ruleId: ID, reason: "OK", explanation: `Data shows ${n.toLocaleString("en-US")} holders (claim: ≥ ${N.toLocaleString("en-US")}).`, evidence };
  const age = ageMs(holdersUpdatedAt, e.now);
  if (n < 0.8 * N && age !== null && age >= 0 && age < 24 * HOUR_MS)
    return { verdict: "contradicted", actual, ruleId: ID, reason: "COUNT_BELOW", explanation: `Data shows ${n.toLocaleString("en-US")} holders (claim: ≥ ${N.toLocaleString("en-US")}).`, evidence };
  if (n < 0.8 * N) return cant(ID, "STALE_OR_UNDATED", "Holder data is older than 24 h or has no update time, so it is not used to contradict.", evidence, actual);
  return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${n.toLocaleString("en-US")} holders, within 20% below the claim.`, evidence, actual);
}
