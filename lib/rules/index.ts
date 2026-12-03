import type { Claim, EvidenceSet, RuleResult } from "../types";
import { cant } from "./util";
import { applyLiq } from "./liq";
import { applyDev } from "./dev";
import { applyAuth } from "./auth";
import { applyHold } from "./hold";
import { applyTop10 } from "./top10";

export const RULES_VERSION_DEFAULT = "1.0.0";

/** Pure: (claim, evidence) -> verdict. Any exception becomes Can't verify (P0-04). */
/**
 * Claim types switched off by the X1 gate (spec section 10). X1 (3 Dec 2026) found developer holding on 75%
 * of graduated tokens; the pre-registered X1b retest on launchpad memecoins found 40/40, so R-DEV is on.
 * DISABLE_R_DEV=1 switches it off again.
 */
export function disabledTypes(): Set<Claim["type"]> {
  const off = typeof process !== "undefined" && process.env?.DISABLE_R_DEV === "1";
  return new Set(off ? ["dev_holding"] : []);
}

export function apply(claim: Claim, evidence: EvidenceSet, disabled: Set<Claim["type"]> = disabledTypes()): RuleResult {
  if (disabled.has(claim.type))
    return cant("R-OFF", "TYPE_DISABLED", "This claim type is switched off: the data source does not cover it reliably enough yet.");
  try {
    switch (claim.type) {
      case "liquidity_locked": return applyLiq(claim, evidence);
      case "dev_holding": return applyDev(claim, evidence);
      case "authority_revoked": return applyAuth(claim, evidence);
      case "holder_count": return applyHold(claim, evidence);
      case "top10_share": return applyTop10(claim, evidence);
      default:
        return cant("R-SCOPE", "OUT_OF_SCOPE", "Not checkable with onchain data.");
    }
  } catch (err) {
    console.error(JSON.stringify({ stage: "rule", level: "error", type: claim.type, err: String(err) }));
    return cant("R-ERR", "RULE_ERROR", "The rule could not be applied to this claim.");
  }
}

export const RULES_TABLE = [
  { id: "R-LIQ", name: "Liquidity locked or burned", supported: "locked % ≥ 95 and no remove events returned (PumpSwap / Meteora DAMM v2 pools)", contradicted: "locked % ≤ 50, or removals ≥ 10% of pool reserve (USD)" },
  { id: "R-DEV", name: "Developer holds ≤ X%", supported: "developer address present and holding ≤ X + 0.5 pp", contradicted: "holding ≥ X + 2 pp" },
  { id: "R-AUTH", name: "Mint / freeze authority revoked", supported: "Solana RPC shows the authority is null", contradicted: "Solana RPC shows the authority is set" },
  { id: "R-HOLD", name: "Holders ≥ N", supported: "holder count ≥ N", contradicted: "count < 0.8 N and data updated < 24 h before the read" },
  { id: "R-TOP10", name: "Top-10 hold ≤ P%", supported: "top-10 share ≤ P", contradicted: "share ≥ P + 5 pp and data updated < 24 h before the read" },
] as const;
