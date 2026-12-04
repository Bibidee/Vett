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
    cardVersion: c.card?.v ?? null, seal: c.card?.seal ?? null, checkedAt: c.card?.checkedAt ?? null, extractor: c.card?.extractor ?? null,
    promotionId: c.promotionId, kind: c.kind, previousCheckId: c.previousCheckId,
    provenance: { sourceKind: c.promotion.sourceKind, visibility: c.promotion.visibility, sourceUrl: c.promotion.sourceUrl, platform: c.promotion.platform, publishedAt: c.promotion.publishedAt },
    receipt: r ? { status: r.status, signature: r.signature, network: r.network, attempts: r.attempts, confirmedAt: r.confirmedAt } : { status: c.card ? "none" : "none", signature: null as string | null, network, attempts: 0, confirmedAt: null as string | null },
  };
}
export type PublicCheck = ReturnType<typeof publicCheck>;
export type { Card };
