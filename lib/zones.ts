import type { ClaimType } from "./types";
export type Zone = { from: number; to: number; kind: "ok" | "cv" | "bad" };
export interface Line { domain: [number, number]; zones: Zone[]; claimed: number; actual: number; unit: "%" | ""; label: string }

/** Rule thresholds as number-line zones (mirrors lib/rules; for display only). */
export function lineFor(type: ClaimType, claimed: number | null, actual: Record<string, unknown> | null): Line | null {
  if (claimed === null || !actual) return null;
  const num = (k: string) => (typeof actual[k] === "number" ? (actual[k] as number) : null);
  if (type === "dev_holding") {
    const a = num("developerHoldingPct"); if (a === null) return null;
    const max = Math.min(100, Math.max(claimed + 6, a * 1.25, 5));
    return { domain: [0, max], unit: "%", label: "Developer holding", claimed, actual: a, zones: [{ from: 0, to: claimed + 0.5, kind: "ok" }, { from: claimed + 0.5, to: claimed + 2, kind: "cv" }, { from: claimed + 2, to: max, kind: "bad" }] };
  }
  if (type === "holder_count") {
    const a = num("holdersCount"); if (a === null) return null;
    const max = Math.max(claimed * 1.4, a * 1.15);
    return { domain: [0, max], unit: "", label: "Holders", claimed, actual: a, zones: [{ from: 0, to: claimed * 0.8, kind: "bad" }, { from: claimed * 0.8, to: claimed, kind: "cv" }, { from: claimed, to: max, kind: "ok" }] };
  }
  if (type === "top10_share") {
    const a = num("top10Pct"); if (a === null) return null;
    return { domain: [0, 100], unit: "%", label: "Top 10 holders' share", claimed, actual: a, zones: [{ from: 0, to: claimed, kind: "ok" }, { from: claimed, to: claimed + 5, kind: "cv" }, { from: claimed + 5, to: 100, kind: "bad" }] };
  }
  if (type === "liquidity_locked") {
    const a = num("lockedLiquidityPct"); if (a === null) return null;
    return { domain: [0, 100], unit: "%", label: "Liquidity locked", claimed: Math.min(claimed, 100), actual: a, zones: [{ from: 0, to: 50, kind: "bad" }, { from: 50, to: 95, kind: "cv" }, { from: 95, to: 100, kind: "ok" }] };
  }
  return null;
}
