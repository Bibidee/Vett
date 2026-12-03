import type { Claim, EvidenceSet, RuleResult } from "../types";
import { cant, noPool, ref, unavailable } from "./util";

const ID = "R-AUTH";
export function applyAuth(c: Claim, e: EvidenceSet): RuleResult {
  // Authority comes from Solana RPC, so it does not depend on a pool existing.
  const un = unavailable(ID, "authority", e.authority); if (un) return un;
  if (e.authority.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Authority data unavailable.");
  const evidence = ref("authority", e.authority);
  const { mint, freeze } = e.authority.data;
  const which = c.authority ?? "both";
  const actual = { mintAuthority: mint, freezeAuthority: freeze };
  const checks = which === "both" ? [["mint", mint], ["freeze", freeze]] as const : which === "mint" ? [["mint", mint]] as const : [["freeze", freeze]] as const;
  const set = checks.filter(([, v]) => v !== null).map(([k]) => k);
  if (set.length > 0) return { verdict: "contradicted", actual, ruleId: ID, reason: "AUTHORITY_SET", explanation: `Solana RPC shows the ${set.join(" and ")} authority is set.`, evidence };
  return { verdict: "supported", actual, ruleId: ID, reason: "OK", explanation: `Solana RPC shows the ${which === "both" ? "mint and freeze" : which} authority is null (revoked).`, evidence };
}
void noPool;
