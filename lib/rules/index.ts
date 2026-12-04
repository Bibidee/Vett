import type { Claim, EvidenceSet, RuleResult } from "../types";
import { cant } from "./util";
import { applyLiqBurn, applyLiqDuration, applyLiqLock, applyLiqNoRemoval, applyLiqPerm } from "./liq";
import { applyDev } from "./dev";
import { applyAuth } from "./auth";
import { applyHold } from "./hold";
import { applyTop10 } from "./top10";
import { RULESET_VERSION } from "./registry";

export { RULESET_VERSION };

/** Claim types switched off by an env flag (X1 gate). Empty by default since X1b passed. */
export function disabledTypes(): Set<Claim["type"]> {
  const off = typeof process !== "undefined" && process.env?.DISABLE_R_DEV === "1";
  return new Set(off ? ["dev_holding"] : []);
}

/** Pure: (claim, evidence) -> verdict. Any exception becomes Can't verify (P0-04). */
export function apply(claim: Claim, evidence: EvidenceSet, disabled: Set<Claim["type"]> = disabledTypes()): RuleResult {
  if (disabled.has(claim.type)) return cant("R-OFF", "TYPE_DISABLED", "This claim type is switched off: the data source does not cover it reliably enough yet.");
  try {
    switch (claim.type) {
      case "liquidity_locked": return applyLiqLock(claim, evidence);
      case "liquidity_burned": return applyLiqBurn(claim, evidence);
      case "liquidity_permanent": return applyLiqPerm(claim, evidence);
      case "liquidity_lock_duration": return applyLiqDuration(claim, evidence);
      case "liquidity_no_removal": return applyLiqNoRemoval(claim, evidence);
      case "dev_holding": return applyDev(claim, evidence);
      case "authority_revoked": return applyAuth(claim, evidence);
      case "holder_count": return applyHold(claim, evidence);
      case "top10_share": return applyTop10(claim, evidence);
      default: return cant("R-SCOPE", "OUT_OF_SCOPE", "Not checkable with onchain data.");
    }
  } catch (err) {
    console.error(JSON.stringify({ stage: "rule", level: "error", type: claim.type, err: String(err) }));
    return cant("R-ERR", "RULE_ERROR", "The rule could not be applied to this claim.");
  }
}

export const RULES_TABLE = [
  { id: "R-LIQ-LOCK", name: "“X% of LP locked” / “LP locked”", supported: "the whole token-wide interval [share × L, share × L + (1 − share) × 100] meets the claim (≥: within 0.5 pp; =: ±1 pp; ≈: ±2 pp); plain “locked” is read as ≥ 95%", contradicted: "the whole interval is ≥ 5 pp on the wrong side (≈: ≥ 10 pp)", abstains: "interval straddles the claim · pool list possibly incomplete (20 returned) · main pool reserve < $1,000 · a removal in the last 48 h · missing field" },
  { id: "R-LIQ-BURN", name: "“LP burned”", supported: "never (not verifiable from available data)", contradicted: "never", abstains: "always, with lock % and removals shown as context" },
  { id: "R-LIQ-PERM / R-LIQ-DUR", name: "“Locked forever” / “locked N days”", supported: "never", contradicted: "never", abstains: "always: permanence and expiry are not in the data" },
  { id: "R-LIQ-REM", name: "“No LP removed”", supported: "0 removals with complete pagination over a pool created after May 2026", contradicted: "any remove event returned", abstains: "unsupported DEX · incomplete pages · pool older than event history" },
  { id: "R-DEV", name: "Developer wallet holds X%", supported: "within 0.5 pp of the bound", contradicted: "≥ 2 pp on the wrong side", abstains: "team / insider claims (broader than one wallet) · missing fields" },
  { id: "R-AUTH", name: "Mint / freeze authority revoked (or not)", supported: "valid mint account, field present and explicitly null (or set, for “not revoked”)", contradicted: "the opposite, read from a valid mint account", abstains: "missing or malformed field · not a mint account · RPC failure" },
  { id: "R-HOLD", name: "Holder count", supported: "meets the bound (≈: within 5%)", contradicted: "≥ 20% on the wrong side", abstains: "holder data undated, older than 24 h or future-dated (both directions)" },
  { id: "R-TOP10", name: "Top 10 hold X%", supported: "meets the bound (≈: ±2 pp)", contradicted: "≥ 5 pp on the wrong side", abstains: "same freshness rule as R-HOLD" },
] as const;
