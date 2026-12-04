import type { Card } from "./card";
import type { CheckRow, ReceiptRow } from "./store";

/** Public JSON shape of a check (API-02). Contains no secrets and no raw upstream payloads. */
export function publicCheck(c: CheckRow & { evidence: { key: string; path: string; fetchedAt: string | null; httpStatus: number | null }[] }, r: ReceiptRow | null, network: string) {
  const claims = (c.card?.claims ?? []).map((x) => ({
    type: x.type, span: x.span, operator: x.operator, value: x.value, verdict: x.verdict, actual: x.actual, rule: x.rule, reason: x.reason, explanation: x.explanation, proposition: x.proposition ?? null, limitations: x.limitations ?? [], modality: x.modality ?? "asserted", ruleVersion: x.ruleVersion ?? null,
    evidence: x.evidence.map((e) => ({ key: e.key, path: e.path, fetchedAt: e.fetchedAt })),
  }));
  const partial = claims.some((x) => x.reason === "EVIDENCE_UNAVAILABLE");
  return {
    id: c.id, status: c.status, tokenAddress: c.tokenAddress, text: c.inputText, errorCode: c.errorCode, createdAt: c.createdAt,
    pool: { address: c.poolAddress, dex: c.poolDex }, claims, partial, rulesVersion: c.rulesVersion, cardHash: c.cardHash,
    context: c.card?.context ?? null,
    receipt: r ? { status: r.status, signature: r.signature, network: r.network } : { status: c.card ? "pending" : "none", signature: null, network },
  };
}
export type PublicCheck = ReturnType<typeof publicCheck>;
export type { Card };
