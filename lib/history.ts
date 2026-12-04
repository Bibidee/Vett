import type { Card, CardClaim } from "./card";

export type ChangeState = "unchanged" | "evidence_changed" | "now_unavailable" | "now_verifiable" | "new_claim" | "dropped_claim";
export const CHANGE_LABEL: Record<ChangeState, string> = {
  unchanged: "No change in verdict",
  evidence_changed: "Evidence changed after the first observation",
  now_unavailable: "Previously verifiable, currently unavailable",
  now_verifiable: "Previously unavailable, now verifiable",
  new_claim: "Not read in the first check",
  dropped_claim: "Not read in the latest check",
};
export interface ClaimHistory { key: string; span: string; type: string; first: CardClaim | null; latest: CardClaim | null; state: ChangeState }

/** Claims are matched across checks by type + exact span. Earlier cards are never modified. */
const keyOf = (c: CardClaim) => `${c.type}|${c.span}`;
const valueOf = (c: CardClaim) => JSON.stringify(c.actual ?? null);

export function diffChecks(first: Card, latest: Card): ClaimHistory[] {
  const a = new Map(first.claims.map((c) => [keyOf(c), c]));
  const b = new Map(latest.claims.map((c) => [keyOf(c), c]));
  const keys = [...new Set([...a.keys(), ...b.keys()])];
  return keys.map((k) => {
    const f = a.get(k) ?? null, l = b.get(k) ?? null;
    const base = { key: k, span: (f ?? l)!.span, type: (f ?? l)!.type, first: f, latest: l };
    if (!f) return { ...base, state: "new_claim" as const };
    if (!l) return { ...base, state: "dropped_claim" as const };
    const fd = f.verdict !== "cant_verify", ld = l.verdict !== "cant_verify";
    if (fd && !ld) return { ...base, state: "now_unavailable" as const };
    if (!fd && ld) return { ...base, state: "now_verifiable" as const };
    if (f.verdict !== l.verdict || (fd && valueOf(f) !== valueOf(l))) return { ...base, state: "evidence_changed" as const };
    return { ...base, state: "unchanged" as const };
  });
}
