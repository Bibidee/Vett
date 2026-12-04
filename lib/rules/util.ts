import type { Claim, EvidenceRef, EvidenceSet, Operator, RuleResult, Slot } from "../types";
import { RULE_VERSIONS, type RuleId } from "./registry";

export const HOUR_MS = 3_600_000;
/** Holder data must have been updated within this window before the read, for Supported AND Contradicted (A-09). */
export const HOLDER_MAX_AGE_MS = 24 * HOUR_MS;
/** Upstream timestamps more than this far in the future are invalid. */
export const FUTURE_SKEW_MS = 5 * 60_000;

export function ref(key: string, s: Slot<unknown> | { state: "skipped" }): EvidenceRef[] {
  if (s.state === "skipped") return [];
  return [{ key, path: s.path ?? "", fetchedAt: s.fetchedAt ?? null, httpStatus: s.httpStatus ?? null }];
}

export function result(ruleId: RuleId, r: Omit<RuleResult, "ruleId" | "ruleVersion">): RuleResult {
  return { ...r, ruleId, ruleVersion: RULE_VERSIONS[ruleId] };
}

export function cant(ruleId: RuleId, reason: string, explanation: string, evidence: EvidenceRef[] = [], actual: RuleResult["actual"] = null, limitations?: string[]): RuleResult {
  return result(ruleId, { verdict: "cant_verify", actual, reason, explanation, evidence, ...(limitations ? { limitations } : {}) });
}

/** Age of an upstream timestamp at read time; null if missing, unparsable or in the future (invalid). */
export function ageMs(iso: string | null | undefined, nowIso: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso), n = Date.parse(nowIso);
  if (Number.isNaN(t) || Number.isNaN(n)) return null;
  const age = n - t;
  return age < -FUTURE_SKEW_MS ? null : Math.max(0, age);
}

export function noPool(ruleId: RuleId, e: EvidenceSet): RuleResult | null {
  return e.noPool ? cant(ruleId, "NO_POOL", "No pool was found for this token in the data source.") : null;
}

export function unavailable(ruleId: RuleId, key: string, s: Slot<unknown>): RuleResult | null {
  if (s.state === "ok") return null;
  return cant(ruleId, "EVIDENCE_UNAVAILABLE", `The ${key} data could not be read (${s.reason}).`, ref(key, s));
}

export const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : (Math.round(n * 100) / 100).toLocaleString("en-US"));

/**
 * Tolerance policy for one comparison. `pad` widens the Supported side (rounding / reporting granularity), `gap` is
 * how far beyond the bound the observed value must be before it Contradicts. Between the two is Can't verify.
 * These are documented engineering margins (METHODOLOGY.md), not statistical confidence.
 */
export interface Tolerance { pad: number; gap: number }
export type Outcome = "supported" | "contradicted" | "band";

/** Compares an observed value with a claimed bound. Works in absolute units (pp for %, holders for counts). */
export function compare(actual: number, op: Operator, claimed: number, t: Tolerance): Outcome {
  switch (op) {
    case ">=": return actual >= claimed - t.pad ? "supported" : actual <= claimed - t.gap ? "contradicted" : "band";
    case ">": return actual > claimed + Math.min(t.pad, 1e-9) ? "supported" : actual <= claimed - t.gap ? "contradicted" : "band";
    case "<=": return actual <= claimed + t.pad ? "supported" : actual >= claimed + t.gap ? "contradicted" : "band";
    case "<": return actual < claimed - Math.min(t.pad, 1e-9) ? "supported" : actual >= claimed + t.gap ? "contradicted" : "band";
    case "=": case "~": { const d = Math.abs(actual - claimed); return d <= t.pad ? "supported" : d >= t.gap ? "contradicted" : "band"; }
    default: return "band";
  }
}

export const OPW: Record<string, string> = { ">": ">", ">=": "≥", "<": "<", "<=": "≤", "=": "=", "~": "≈", is: "is" };

/** Claims that are not present-tense factual assertions about this token are never decided. */
export function precheck(ruleId: RuleId, c: Claim, e: EvidenceSet): RuleResult | null {
  if (c.modality && c.modality !== "asserted")
    return cant(ruleId, "NOT_ASSERTED", `This is ${c.modality === "question" ? "a question" : c.modality === "future" ? "a promise or target about the future" : c.modality === "hypothetical" ? "a conditional statement" : "a statement attributed to someone else"}, not a present fact, so it is not checked.`);
  if (c.ambiguity) return cant(ruleId, "AMBIGUOUS_CLAIM", `The claim could not be read reliably: ${c.ambiguity}.`);
  if (c.otherAddresses?.length) return cant(ruleId, "OTHER_TOKEN", "This sentence names a different token address, so it is not checked against this token.");
  if (c.tickers?.length && e.info.state === "ok" && e.info.data.symbol) {
    const sym = e.info.data.symbol.toUpperCase().replace(/^\$/, "");
    if (!c.tickers.includes(sym)) return cant(ruleId, "OTHER_TOKEN", `This sentence names $${c.tickers.join(", $")}, but the checked token is $${sym}.`);
  }
  return null;
}
