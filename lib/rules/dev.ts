import type { Claim, EvidenceSet, RuleResult } from "../types";
import { cant, fmt, noPool, ref, unavailable } from "./util";

const ID = "R-DEV";
export function applyDev(c: Claim, e: EvidenceSet): RuleResult {
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "info", e.info); if (un) return un;
  if (e.info.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token info unavailable.");
  const evidence = ref("info", e.info);
  if (c.value === null || c.value < 0 || c.value > 100) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable percentage.", evidence);
  if (c.operator === ">=") return cant(ID, "AMBIGUOUS_CLAIM", "Only an upper bound on developer holding can be checked.", evidence);
  const X = c.value;
  const { developerAddress, developerHoldingPct: h } = e.info.data;
  const actual = { developerAddress, developerHoldingPct: h };
  if (!developerAddress || h === null) return cant(ID, "FIELD_MISSING", "Developer address or holding was not returned for this token.", evidence, actual);
  if (h >= X + 2) return { verdict: "contradicted", actual, ruleId: ID, reason: "HOLDING_ABOVE", explanation: `Data shows the developer wallet holds ${fmt(h)}% (claim: ≤ ${fmt(X)}%).`, evidence };
  if (h <= X + 0.5) return { verdict: "supported", actual, ruleId: ID, reason: "OK", explanation: `Data shows the developer wallet holds ${fmt(h)}% (claim: ≤ ${fmt(X)}%).`, evidence };
  return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(h)}%, within the tolerance band of the claim (≤ ${fmt(X)}%).`, evidence, actual);
}
