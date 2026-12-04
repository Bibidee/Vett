import type { PublicCheck } from "./view";

export const ICON = { supported: "✓", contradicted: "×", cant_verify: "?" } as const;
export const WORD = { supported: "Supported", contradicted: "Contradicted", cant_verify: "Can’t verify" } as const;
export const REASONS: Record<string, string> = {
  OUT_OF_SCOPE: "Not checkable onchain", NO_POOL: "No pool found", EVIDENCE_UNAVAILABLE: "Data unavailable", FIELD_MISSING: "Field not returned",
  BETWEEN_THRESHOLDS: "Between rule thresholds", STALE_OR_UNDATED: "Data too old to contradict", NO_REMOVAL_DATA: "Removals unchecked on this DEX",
  AMBIGUOUS_CLAIM: "Claim too vague", RULE_ERROR: "Rule error", TYPE_DISABLED: "Claim type switched off",
};
export const LABEL: Record<string, string> = {
  developerHoldingPct: "Developer holds", developerAddress: "Developer wallet", holdersCount: "Holders", top10Pct: "Top 10 hold", lastUpdated: "Holder data updated",
  lockedLiquidityPct: "Liquidity locked", removeEvents: "Removal events", removedUsd: "Removed (USD)", removedSharePct: "Removed vs reserve",
  mintAuthority: "Mint authority", freezeAuthority: "Freeze authority",
};
const PCT = new Set(["developerHoldingPct", "top10Pct", "lockedLiquidityPct", "removedSharePct"]);
export const fmtVal = (k: string, v: unknown) =>
  v === null || v === undefined ? "—" : typeof v === "number" ? `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}${PCT.has(k) ? "%" : ""}` : String(v);

type ClaimView = Pick<PublicCheck["claims"][number], "actual" | "reason">;
/** What the chain shows, in one line: the number the rule used, never a long address. */
export function shows(c: ClaimView): string {
  const a = c.actual as Record<string, unknown> | null;
  if (!a) return REASONS[c.reason] ?? "—";
  if ("mintAuthority" in a || "freezeAuthority" in a) {
    const st = (v: unknown) => (v === null ? "revoked" : "set");
    return `Mint ${st(a.mintAuthority)} · Freeze ${st(a.freezeAuthority)}`;
  }
  const n = Object.entries(a).find(([, v]) => typeof v === "number");
  return n ? `${LABEL[n[0]] ?? n[0]} ${fmtVal(n[0], n[1])}` : (REASONS[c.reason] ?? "—");
}
export const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);
export const solscan = (kind: "tx" | "account" | "token", id: string, network: string) =>
  `https://solscan.io/${kind}/${id}${network === "devnet" ? "?cluster=devnet" : ""}`;
export const TELEGRAM_BOT = "VettCheckBot";
export const TELEGRAM_URL = `https://t.me/${TELEGRAM_BOT}`;
export const GITHUB_URL = "https://github.com/Bibidee/Vett";
