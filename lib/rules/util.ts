import type { EvidenceRef, EvidenceSet, RuleResult, Slot } from "../types";

export const HOUR_MS = 3_600_000;

export function ref(key: string, s: Slot<unknown> | { state: "skipped" }): EvidenceRef[] {
  if (s.state === "skipped") return [];
  return [{ key, path: s.path ?? "", fetchedAt: s.fetchedAt ?? null, httpStatus: s.httpStatus ?? null }];
}

export function cant(ruleId: string, reason: string, explanation: string, evidence: EvidenceRef[] = [], actual: RuleResult["actual"] = null): RuleResult {
  return { verdict: "cant_verify", actual, ruleId, reason, explanation, evidence };
}

export function ageMs(iso: string | null, nowIso: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  const n = Date.parse(nowIso);
  if (Number.isNaN(t) || Number.isNaN(n)) return null;
  return n - t;
}

export function noPool(ruleId: string, e: EvidenceSet): RuleResult | null {
  return e.noPool ? cant(ruleId, "NO_POOL", "No pool was found for this token in the data source.") : null;
}

export function unavailable(ruleId: string, key: string, s: Slot<unknown>): RuleResult | null {
  if (s.state === "ok") return null;
  return cant(ruleId, "EVIDENCE_UNAVAILABLE", `The ${key} data could not be read (${s.reason}).`, ref(key, s));
}

export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
