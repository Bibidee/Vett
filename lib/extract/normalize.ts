import type { Claim } from "../types";

const pct = (v: number) => `${v}%`;
const usdFmt = (n: number) => (n >= 1e9 ? `$${+(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${+(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${+(n / 1e3).toFixed(1)}k` : `$${n}`);
const hoursFmt = (h: number) => (h < 1 ? `${Math.round(h * 60)} minutes` : h < 48 ? `${+h.toFixed(1)} hours` : `${+(h / 24).toFixed(1)} days`);
const OPW: Record<string, string> = { ">": ">", ">=": "≥", "<": "<", "<=": "≤", "=": "=", "~": "≈", is: "is" };

/**
 * Turns a claim into an explicit proposition. Bare numbers get a documented reading (METHODOLOGY.md §Normalisation):
 * - "LP locked" (no number) → locked ≥ 95% ("substantially all"); "100% locked" → = 100% (±1 pp).
 * - "dev holds 2%" → ≈ 2% (±0.5 pp supports, ≥ 2 pp away contradicts); "top 10 hold 20%" → ≈ 20%.
 * - "5k holders" → ≥ 5,000 (counts are read as lower bounds).
 * The reading is shown on the card next to the original words, so nothing is replaced silently.
 */
export function normalize(c: Claim): Claim {
  const x = { ...c };
  switch (x.type) {
    case "liquidity_locked":
      if (x.value === null) { x.value = 95; x.operator = ">="; x.unit = "pct"; x.proposition = "Liquidity locked ≥ 95% (unquantified “locked” read as substantially all)"; break; }
      x.unit = "pct";
      x.operator ??= x.value >= 100 ? "=" : "~";
      x.proposition = `Liquidity locked ${OPW[x.operator]} ${pct(x.value)}`;
      break;
    case "dev_holding":
      x.unit = "pct"; x.operator ??= "~";
      x.proposition = `${x.subject === "team" ? "Team" : x.subject === "insiders" ? "Insiders" : "Developer wallet"} holds ${OPW[x.operator]} ${pct(x.value ?? 0)} of supply`;
      break;
    case "holder_count":
      x.unit = "count"; x.operator ??= ">=";
      x.proposition = `Holder count ${OPW[x.operator]} ${(x.value ?? 0).toLocaleString("en-US")}`;
      break;
    case "top10_share":
      x.unit = "pct"; x.operator ??= "~";
      x.proposition = `Top 10 wallets hold ${OPW[x.operator]} ${pct(x.value ?? 0)} of supply`;
      break;
    case "authority_revoked": {
      x.unit = "bool"; x.operator = "is"; x.authority ??= "both";
      const which = x.authority === "both" ? "Mint and freeze authority" : x.authority === "mint" ? "Mint authority" : "Freeze authority";
      x.proposition = `${which} ${x.negated ? "is NOT revoked (still set)" : "is revoked (null)"}`;
      break;
    }
    case "market_cap":
      x.unit = "usd"; if (!x.operator || x.operator === "=") x.operator = "~"; // a stated market value is read as approximate
      x.proposition = `Market cap / FDV ${OPW[x.operator]} ${usdFmt(x.value ?? 0)}`;
      break;
    case "token_age":
      x.unit = "hours"; if (!x.operator || x.operator === "=") x.operator = "~";
      x.proposition = x.operator === ">=" || x.operator === ">" ? `Token at least ${hoursFmt(x.value ?? 0)} old` : x.operator === "<=" || x.operator === "<" ? `Token no more than ${hoursFmt(x.value ?? 0)} old` : `Token launched about ${hoursFmt(x.value ?? 0)} ago (earliest listed pool)`;
      break;
    case "graduated":
      x.unit = "bool"; x.operator = "is";
      x.proposition = x.negated ? "Token has NOT graduated from its launchpad" : "Token graduated from its launchpad bonding curve";
      break;
    case "liquidity_burned": x.proposition = `LP tokens ${x.negated ? "NOT " : ""}burned`; break;
    case "liquidity_permanent": x.proposition = "Liquidity permanently locked"; break;
    case "liquidity_lock_duration": x.unit = "days"; x.proposition = `Liquidity locked for ${x.value ?? "?"} days`; break;
    case "liquidity_no_removal": x.proposition = "No liquidity has been removed from the pool"; break;
    default: x.proposition = "Off-chain or non-factual statement";
  }
  return x;
}
