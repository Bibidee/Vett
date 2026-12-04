import type { Claim, EvidenceSet, RuleResult } from "../types";
import { HOLDER_MAX_AGE_MS, OPW, ageMs, cant, compare, fmt, noPool, precheck, ref, result, unavailable } from "./util";

const ID = "R-TOP10" as const;
/** R-TOP10: share held by the 10 largest wallets, freshness-gated in both directions. */
export function applyTop10(c: Claim, e: EvidenceSet): RuleResult {
  const pre = precheck(ID, c, e); if (pre) return pre;
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "info", e.info); if (un) return un;
  if (e.info.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token info unavailable.");
  const evidence = ref("info", e.info);
  if (c.negated || c.value === null || c.value < 0 || c.value > 100 || !c.operator) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable percentage.", evidence);
  const { top10Pct: t, holdersUpdatedAt } = e.info.data;
  const actual = { top10Pct: t, lastUpdated: holdersUpdatedAt };
  if (t === null) return cant(ID, "FIELD_MISSING", "Top-10 share was not returned for this token.", evidence, actual);
  const age = ageMs(holdersUpdatedAt, e.now);
  if (age === null || age > HOLDER_MAX_AGE_MS) return cant(ID, "STALE_OR_UNDATED", "Holder data is older than 24 hours, undated or dated in the future, so it is not used for a verdict either way.", evidence, actual);
  const out = compare(t, c.operator, c.value, c.operator === "~" ? { pad: 2, gap: 5 } : { pad: 0, gap: 5 });
  const claim = `claim: ${OPW[c.operator]} ${fmt(c.value)}%`;
  const limitations = ["Share of total supply including all wallet types (pools, exchanges, treasuries)."];
  if (out === "band") return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(t)}%, inside the tolerance band of the claim (${claim}).`, evidence, actual, limitations);
  return result(ID, { verdict: out, actual, reason: out === "supported" ? "OK" : "SHARE_MISMATCH", explanation: `Data shows the top 10 holders hold ${fmt(t)}% (${claim}).`, evidence, limitations });
}
