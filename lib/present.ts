import type { PublicCheck } from "./view";

export const ICON = { supported: "✓", contradicted: "×", cant_verify: "?" } as const;
export const WORD = { supported: "Supported", contradicted: "Contradicted", cant_verify: "Can’t verify" } as const;
export const REASONS: Record<string, string> = {
  OUT_OF_SCOPE: "Not checkable onchain", NO_POOL: "No pool found", EVIDENCE_UNAVAILABLE: "Data unavailable", FIELD_MISSING: "Field not returned",
  BETWEEN_THRESHOLDS: "Between rule thresholds", STALE_OR_UNDATED: "Data too old to contradict", NO_REMOVAL_DATA: "Removals unchecked on this DEX",
  AMBIGUOUS_CLAIM: "Claim could not be read reliably", RULE_ERROR: "Rule error", TYPE_DISABLED: "Claim type switched off",
  NOT_ASSERTED: "Not a present-tense claim", OTHER_TOKEN: "About a different token", SCOPE_BROADER_THAN_EVIDENCE: "Broader than the data covers",
  POOL_EMPTY_OR_UNKNOWN: "Pool is empty or unknown", SCOPE_MULTI_POOL: "Liquidity spread across pools", SCOPE_UNKNOWN: "Pool list may be incomplete", SCOPE_UNRESOLVED: "Token-wide range straddles the claim", STALE_VS_RECENT_REMOVAL: "Recent removal not reflected yet",
  BURN_NOT_VERIFIABLE: "Burning not verifiable", PERMANENCE_NOT_VERIFIABLE: "Permanence not verifiable", LOCK_DURATION_UNAVAILABLE: "Lock duration not in data",
  UNSUPPORTED_DEX: "No event data for this DEX", EVIDENCE_INCOMPLETE: "Event history incomplete", HISTORY_BEFORE_COVERAGE: "Pool older than event history",
  AUTHORITY_UNKNOWN: "Authority field missing or malformed", OK: "Matches the claim", LOCKED_MISMATCH: "Locked % differs", HOLDING_MISMATCH: "Holding differs",
  COUNT_MISMATCH: "Holder count differs", SHARE_MISMATCH: "Top-10 share differs", AUTHORITY_SET: "Authority still set", AUTHORITY_REVOKED: "Authority revoked",
  REMOVALS_FOUND: "Removals found",
  MOVED_SINCE: "True earlier, not now", NEVER_REACHED: "Never reached in 7 days", NO_HISTORY: "No price history", MINT_MAY_BE_OLDER: "Mint may predate its pool", TOKEN_OLDER: "Token is older", NO_LAUNCHPAD_DATA: "No launchpad data", GRADUATION_MISMATCH: "Graduation differs",
};
/** Coingecko DEX / launchpad ids → names people use. Unknown ids are shown as Coingecko names them. */
const DEX_NAMES: Record<string, string> = {
  "pump-fun": "Pump.fun", pumpswap: "PumpSwap", raydium: "Raydium", "raydium-clmm": "Raydium CLMM", "raydium-launchlab": "Raydium LaunchLab", "raydium-cp": "Raydium CPMM",
  "bags-fm": "Bags", "meteora-damm-v2": "Meteora DAMM v2", "meteora-dlmm": "Meteora DLMM", meteora: "Meteora", "meteora-dbc": "Meteora DBC", orca: "Orca", "bonk-fun": "Bonk.fun", "letsbonk-fun": "LetsBonk", moonshot: "Moonshot", "believe-app": "Believe", "jupiter-studio": "Jupiter Studio", "boop-fun": "Boop.fun",
};
export const dexName = (id: string | null | undefined) => (id ? DEX_NAMES[id] ?? id : null);
export function venueLine(v: { launchedOn: string | null; tradesOn: string | null; graduated: boolean | null; graduatedAt: string | null } | undefined | null): string | null {
  if (!v || (!v.launchedOn && !v.tradesOn)) return null;
  const l = dexName(v.launchedOn), t = dexName(v.tradesOn);
  const parts: string[] = [];
  if (l && t && l !== t) parts.push(`Launched on ${l}`, `trades on ${t}`);
  else if (t) parts.push(`Trades on ${t}`);
  if (v.graduated === true) parts.push(`graduated${v.graduatedAt ? ` ${v.graduatedAt.slice(0, 10)}` : ""}`);
  else if (v.graduated === false) parts.push("still on its bonding curve");
  return parts.join(" · ");
}
export const MODALITY: Record<string, string> = { question: "question", future: "promise / target", hypothetical: "conditional", reported: "attributed to others" };
export const LABEL: Record<string, string> = {
  developerHoldingPct: "Developer holds", developerAddress: "Developer wallet", holdersCount: "Holders", top10Pct: "Top 10 hold", lastUpdated: "Holder data updated",
  lockedLiquidityPct: "Liquidity locked", removeEvents: "Removal events", removedUsd: "Removed (USD)", removedSharePct: "Removed vs reserve",
  mintAuthority: "Mint authority", freezeAuthority: "Freeze authority", reserveUsd: "Pool reserve (USD)", mainPoolSharePct: "Main pool share of liquidity", listedPools: "Pools listed", tokenWideLockedMinPct: "Token-wide locked (min)", tokenWideLockedMaxPct: "Token-wide locked (max)",
  marketCapUsd: "Market cap / FDV", capBasis: "Figure used", priceUsd: "Price (USD)", rangeLowUsd: "7-day low (scaled)", rangeHighUsd: "7-day high (scaled)", windowDays: "Window (days)", firstPoolAgeHours: "Earliest pool age (h)", firstPoolCreatedAt: "Earliest pool created", poolListComplete: "Pool list complete", graduated: "Graduated", graduationPct: "Bonding curve filled", graduatedAt: "Graduated at", movedToPool: "Moved to pool",
  historyComplete: "Event history complete", poolCreatedAt: "Pool created", tokenProgram: "Token program",
};
const PCT = new Set(["developerHoldingPct", "top10Pct", "lockedLiquidityPct", "removedSharePct", "mainPoolSharePct", "tokenWideLockedMinPct", "tokenWideLockedMaxPct", "graduationPct"]);
const USD = new Set(["marketCapUsd", "rangeLowUsd", "rangeHighUsd"]);
const usdShort = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(2)}`);
export const fmtVal = (k: string, v: unknown) =>
  v === null || v === undefined ? "—" : typeof v === "number" && USD.has(k) ? usdShort(v) : typeof v === "number" ? `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}${PCT.has(k) ? "%" : ""}` : String(v);

type ClaimView = Pick<PublicCheck["claims"][number], "actual" | "reason">;
/** What the chain shows, in one line: the number the rule used, never a long address. */
export function shows(c: ClaimView): string {
  const a = c.actual as Record<string, unknown> | null;
  if (!a) return REASONS[c.reason] ?? "—";
  if ("mintAuthority" in a || "freezeAuthority" in a) {
    const st = (v: unknown) => (v === null ? "revoked" : v === "unknown" || v === undefined ? "unknown" : "set");
    return `Mint ${st(a.mintAuthority)} · Freeze ${st(a.freezeAuthority)}`;
  }
  const PRIORITY = ["developerHoldingPct", "holdersCount", "top10Pct", "lockedLiquidityPct", "removeEvents", "marketCapUsd", "firstPoolAgeHours", "graduationPct"];
  const n = PRIORITY.map((k) => [k, a[k]] as const).find(([, v]) => typeof v === "number") ?? Object.entries(a).find(([, v]) => typeof v === "number");
  return n ? `${LABEL[n[0]] ?? n[0]} ${fmtVal(n[0], n[1])}` : (REASONS[c.reason] ?? "—");
}
export const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);
export const solscan = (kind: "tx" | "account" | "token", id: string, network: string) =>
  `https://solscan.io/${kind}/${id}${network === "devnet" ? "?cluster=devnet" : ""}`;
export const TELEGRAM_BOT = "VettCheckBot";
export const TELEGRAM_URL = `https://t.me/${TELEGRAM_BOT}`;
export const GITHUB_URL = "https://github.com/Bibidee/Vett";
