import type { Claim, EvidenceSet, RuleResult } from "../types";
import { HOLDER_MAX_AGE_MS, OPW, ageMs, cant, compare, fmt, noPool, precheck, ref, result, unavailable } from "./util";

const ID = "R-HOLD" as const;
/** R-HOLD: holder count, with the same 24 h freshness requirement for Supported and Contradicted (A-09). */
export function applyHold(c: Claim, e: EvidenceSet): RuleResult {
  const pre = precheck(ID, c, e); if (pre) return pre;
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "info", e.info); if (un) return un;
  if (e.info.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token info unavailable.");
  const evidence = ref("info", e.info);
  if (c.negated || c.value === null || c.value < 0 || !c.operator) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable holder count.", evidence);
  const N = c.value;
  const { holdersCount: n, holdersUpdatedAt } = e.info.data;
  const actual = { holdersCount: n, lastUpdated: holdersUpdatedAt };
  if (n === null) return cant(ID, "FIELD_MISSING", "Holder count was not returned for this token.", evidence, actual);
  const age = ageMs(holdersUpdatedAt, e.now);
  if (age === null || age > HOLDER_MAX_AGE_MS) return cant(ID, "STALE_OR_UNDATED", "Holder data is older than 24 hours, undated or dated in the future, so it is not used for a verdict either way.", evidence, actual);
  const out = compare(n, c.operator, N, c.operator === "~" ? { pad: 0.05 * N, gap: 0.2 * N } : { pad: 0, gap: 0.2 * N });
  const claim = `claim: ${OPW[c.operator]} ${fmt(N)}`;
  const limitations = ["Holder data is in beta at Coingecko and counts every non-empty wallet."];
  if (out === "band") return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(n)} holders, within 20% of the claim (${claim}).`, evidence, actual, limitations);
  return result(ID, { verdict: out, actual, reason: out === "supported" ? "OK" : "COUNT_MISMATCH", explanation: `Data shows ${fmt(n)} holders (${claim}).`, evidence, limitations });
}
