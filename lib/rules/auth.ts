import type { AuthState, Claim, EvidenceSet, RuleResult } from "../types";
import { cant, precheck, ref, result, unavailable } from "./util";

const ID = "R-AUTH" as const;
const legacy = (v: string | null | undefined): AuthState => (v === null ? { state: "null" } : typeof v === "string" ? { state: "set", key: v } : { state: "unknown", why: "missing" });

/**
 * R-AUTH: Solana RPC is authoritative. Only an explicit null on a valid mint account proves revocation; missing or
 * malformed fields are unknown (A-10). Mint and freeze are judged separately; "NOT revoked" expects the authority set.
 */
export function applyAuth(c: Claim, e: EvidenceSet): RuleResult {
  const pre = precheck(ID, c, e); if (pre) return pre;
  const un = unavailable(ID, "authority", e.authority); if (un) return un;
  if (e.authority.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Authority data unavailable.");
  const evidence = ref("authority", e.authority);
  const d = e.authority.data;
  const states = { mint: d.mintState ?? legacy(d.mint), freeze: d.freezeState ?? legacy(d.freeze) };
  const which = c.authority ?? "both";
  const keys = which === "both" ? (["mint", "freeze"] as const) : ([which] as const);
  const expect = c.negated ? "set" : "null";
  const actual = { mintAuthority: states.mint.state === "set" ? states.mint.key : states.mint.state === "null" ? null : "unknown", freezeAuthority: states.freeze.state === "set" ? states.freeze.key : states.freeze.state === "null" ? null : "unknown", tokenProgram: d.program ?? null };
  const limitations = ["Revoked authorities remove two specific controls; they do not make a token safe.",
    ...(d.program === "token-2022" ? [`Token-2022 mint${d.extensions?.length ? ` with extensions: ${d.extensions.join(", ")}` : ""}; extensions can add other controls not covered here.`] : [])];
  const unknown = keys.filter((k) => states[k].state === "unknown");
  if (unknown.length) return cant(ID, "AUTHORITY_UNKNOWN", `The ${unknown.join(" and ")} authority field is missing or malformed in the RPC response, so it is not treated as revoked.`, evidence, actual, limitations);
  const wrong = keys.filter((k) => states[k].state !== expect);
  const label = which === "both" ? "mint and freeze" : which;
  if (wrong.length) return result(ID, { verdict: "contradicted", actual, reason: expect === "null" ? "AUTHORITY_SET" : "AUTHORITY_REVOKED", explanation: `Solana RPC shows the ${wrong.join(" and ")} authority is ${expect === "null" ? "set" : "revoked (null)"}.`, evidence, limitations });
  return result(ID, { verdict: "supported", actual, reason: "OK", explanation: `Solana RPC shows the ${label} authority ${expect === "null" ? "is revoked (null)" : "is set"}.`, evidence, limitations });
}
