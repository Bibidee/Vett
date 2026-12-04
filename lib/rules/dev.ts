import type { Claim, EvidenceSet, RuleResult } from "../types";
import { OPW, cant, compare, fmt, noPool, precheck, ref, result, unavailable } from "./util";

const ID = "R-DEV" as const;
/** R-DEV: the one developer wallet Coingecko identifies. Team / insider claims are broader than that evidence (A-07). */
export function applyDev(c: Claim, e: EvidenceSet): RuleResult {
  const pre = precheck(ID, c, e); if (pre) return pre;
  if (c.subject === "team" || c.subject === "insiders")
    return cant(ID, "SCOPE_BROADER_THAN_EVIDENCE", `The claim is about the ${c.subject}; the data covers only one identified developer wallet, so it cannot confirm or refute a ${c.subject}-wide figure.`);
  const np = noPool(ID, e); if (np) return np;
  const un = unavailable(ID, "info", e.info); if (un) return un;
  if (e.info.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token info unavailable.");
  const evidence = ref("info", e.info);
  if (c.negated) return cant(ID, "AMBIGUOUS_CLAIM", "A denied holding claim is not checked.", evidence);
  if (c.value === null || c.value < 0 || c.value > 100 || !c.operator) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable percentage.", evidence);
  const { developerAddress, developerHoldingPct: h } = e.info.data;
  const actual = { developerAddress, developerHoldingPct: h };
  if (!developerAddress || h === null) return cant(ID, "FIELD_MISSING", "Developer address or holding was not returned for this token.", evidence, actual);
  const limitations = ["Covers the one developer wallet Coingecko identifies, not the team, related wallets or insiders.", "Coingecko does not publish an update time for this field; the value is as reported at the read time shown."];
  const out = compare(h, c.operator, c.value, { pad: 0.5, gap: 2 });
  const claim = `claim: ${OPW[c.operator]} ${fmt(c.value)}%`;
  if (out === "band") return cant(ID, "BETWEEN_THRESHOLDS", `Data shows ${fmt(h)}%, inside the tolerance band of the claim (${claim}).`, evidence, actual, limitations);
  return result(ID, { verdict: out, actual, reason: out === "supported" ? "OK" : "HOLDING_MISMATCH", explanation: `Data shows the identified developer wallet holds ${fmt(h)}% (${claim}).`, evidence, limitations });
}
