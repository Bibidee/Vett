import canonicalize from "canonicalize";
import { createHash } from "node:crypto";
import type { Claim, EvidenceRef, RuleResult } from "./types";

export interface CardClaim {
  type: Claim["type"]; span: string; operator: Claim["operator"]; value: number | null; unit: Claim["unit"]; authority: Claim["authority"];
  verdict: RuleResult["verdict"]; actual: RuleResult["actual"]; rule: string; reason: string; explanation: string; evidence: EvidenceRef[];
  /** v2 fields (absent on cards sealed with rules 1.0.0). */
  ruleVersion?: string; start?: number; end?: number; negated?: boolean; modality?: Claim["modality"]; subject?: Claim["subject"] | null;
  proposition?: string; ambiguity?: string | null; limitations?: string[];
}
/** Point-in-time market snapshot shown with the card (context, not evidence; inside the hash so the card is complete). */
export interface CardContext {
  name: string | null; symbol: string | null; imageUrl: string | null;
  priceUsd: number | null; priceChange24hPct: number | null; marketCapUsd: number | null; fdvUsd: number | null; liquidityUsd: number | null; volume24hUsd: number | null;
  holders: number | null; distribution: { top10: number | null; d11_20: number | null; d21_40: number | null; rest: number | null } | null;
  chart: [number, number][]; chartTimeframe: string | null; sourcePaths: string[];
  /** Where it launched (earliest listed pool's DEX or launchpad), where it trades now, and graduation state; ids as Coingecko names them. */
  venue?: { launchedOn: string | null; tradesOn: string | null; graduated: boolean | null; graduatedAt: string | null };
}
/** v2: binds the expected receipt signer and network into the hashed artifact, plus an evidence manifest. */
export interface Seal { network: string; signer: string; memoVersion: "v2" }
export interface Manifest { ruleset: string; rules: Record<string, string>; evidence: { key: string; path: string; fetchedAt: string | null; httpStatus: number | null; ok: boolean; data: unknown }[]; note: string }
export interface Card {
  v: 1 | 2;
  seal?: Seal;
  manifest?: Manifest; checkId: string; token: string; pool: string | null; dex: string | null; rulesVersion: string; extractor: string;
  text: string; checkedAt: string; claims: CardClaim[];
  context?: CardContext;
}

export function buildCard(i: { seal?: Seal; manifest?: Manifest; context?: CardContext; checkId: string; token: string; pool: string | null; dex: string | null; rulesVersion: string; extractor: string; text: string; checkedAt: string; claims: Claim[]; results: RuleResult[] }): Card {
  return {
    ...(i.context ? { context: i.context } : {}),
    ...(i.seal ? { seal: i.seal } : {}),
    ...(i.manifest ? { manifest: i.manifest } : {}),
    v: i.seal ? 2 : 1, checkId: i.checkId, token: i.token, pool: i.pool, dex: i.dex, rulesVersion: i.rulesVersion, extractor: i.extractor, text: i.text, checkedAt: i.checkedAt,
    claims: i.claims.map((c, n) => {
      const r = i.results[n];
      return { type: c.type, span: c.span, operator: c.operator, value: c.value, unit: c.unit, authority: c.authority,
        verdict: r.verdict, actual: r.actual, rule: r.ruleId, reason: r.reason, explanation: r.explanation, evidence: r.evidence,
        ruleVersion: r.ruleVersion ?? null, start: c.start ?? null, end: c.end ?? null, negated: c.negated ?? false, modality: c.modality ?? "asserted",
        subject: c.subject ?? null, proposition: c.proposition ?? null, ambiguity: c.ambiguity ?? null, limitations: r.limitations ?? [] } as CardClaim;
    }),
  };
}

/** RFC 8785 JCS then SHA-256 (hex). Anyone can recompute this from the public card JSON. */
export function canonicalCard(card: Card): string {
  const s = canonicalize(card);
  if (s === undefined) throw new Error("CANONICALIZE_FAILED");
  return s;
}
export const hashCard = (card: Card): string => createHash("sha256").update(canonicalCard(card), "utf8").digest("hex");
export const memoFor = (checkId: string, hash: string, version: "v1" | "v2" = "v2") => `vett:${version}:${checkId}:${hash}`;
