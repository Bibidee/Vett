import type { Claim } from "../types";
import { annotate } from "./analyze";
import { normalize } from "./normalize";

/**
 * Defence in depth for LLM output: re-read every claim with the deterministic analyser. The model can make a claim
 * *less* assertive (question, promise…) but never more; a negation disagreement makes the claim ambiguous, and a value
 * that is not written in the span is ambiguous. Ambiguous claims are always Can't verify.
 */
export function guardClaims(text: string, claims: Claim[], token: string | null): Claim[] {
  return claims.map((c) => {
    const a = annotate(text, c, token);
    const modality = c.modality && c.modality !== "asserted" ? c.modality : a.modality;
    let ambiguity = a.ambiguity;
    if (c.type !== "other" && c.negated !== undefined && c.negated !== a.negated) ambiguity ??= "negation unclear (model and text analysis disagree)";
    if (c.type === "dev_holding" && c.subject && a.subject && c.subject !== a.subject) ambiguity ??= "unclear whose holding is claimed";
    return normalize({ ...a, modality, ambiguity });
  });
}
