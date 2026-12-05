import type { Claim, EvidenceSet, RuleResult } from "../types";
import { OPW, cant, fmt, noPool, precheck, ref, result, unavailable } from "./util";

/**
 * Rules for claims about the market, from Coingecko's token-level data (rules 2.2.0).
 *
 * Market numbers move, and a promotion is usually older than the check. So a claim that fails *now* is only Contradicted
 * when the token's price range over the last 7 days (4 h candles) shows it could not have been true at any point in that
 * window. Not true now but possible earlier in the window → Can't verify, with the range shown. A claim that holds now is
 * Supported, and the card says it is a point-in-time reading.
 */
const WINDOW_DAYS = 7;
const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${fmt(n)}`);
const hours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${fmt(Math.round(h * 10) / 10)} h` : `${fmt(Math.round((h / 24) * 10) / 10)} days`);

/** R-MCAP: "market cap / mcap / FDV is X". Market cap when Coingecko has a verified one, otherwise FDV (said on the card). */
export function applyMarketCap(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-MCAP" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  const np = noPool(ID, e); if (np) return np;
  if (!e.market) return cant(ID, "EVIDENCE_UNAVAILABLE", "Token market data was not read.");
  const un = unavailable(ID, "market", e.market); if (un) return un;
  if (e.market.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token market data unavailable.");
  const evidence = [...ref("market", e.market), ...(e.chart ? ref("price_history", e.chart) : [])];
  if (c.negated || c.value === null || c.value <= 0) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable market-cap figure.", evidence);
  const { priceUsd, marketCapUsd, fdvUsd } = e.market.data;
  const now = marketCapUsd ?? fdvUsd, basis = marketCapUsd !== null ? "market cap" : "FDV";
  if (now === null || priceUsd === null || priceUsd <= 0) return cant(ID, "FIELD_MISSING", "Market cap or price was not returned for this token.", evidence);
  const V = c.value, op = c.operator ?? "~", tol = op === "~" || op === "=" ? 0.15 : 0.05;
  const limitations = [
    basis === "FDV" ? "Coingecko reports no verified market cap for this token, so fully diluted value (price × total supply) is used; it can differ from a circulating-supply market cap." : "Market cap as reported by Coingecko.",
    "Market values move quickly: this compares the claim with the figure at the read time.",
    ...(e.pool.state === "ok" && e.pool.data.reserveUsd !== null && e.pool.data.reserveUsd < 1000 ? ["The main pool holds under $1,000 of liquidity, so this value is price × supply on paper and not a value anyone could sell at."] : []),
  ];
  const holds = (x: number) => op === ">=" ? x >= V * (1 - tol) : op === ">" ? x > V : op === "<=" ? x <= V * (1 + tol) : op === "<" ? x < V : Math.abs(x - V) <= V * 0.15;
  const actual: Record<string, unknown> = { marketCapUsd: now, capBasis: basis, priceUsd };
  const claim = `claim: ${OPW[op]} ${usd(V)}`;
  if (holds(now)) return result(ID, { verdict: "supported", actual, reason: "OK", explanation: `Data shows a ${basis} of ${usd(now)} at the read time (${claim}).`, evidence, limitations });

  const ch = e.chart?.state === "ok" ? e.chart.data : null;
  if (!ch || ch.highMax == null || ch.lowMin == null || !(ch.highMax > 0)) return cant(ID, "NO_HISTORY", `Data shows a ${basis} of ${usd(now)} now (${claim}), and price history is unavailable, so an earlier value cannot be ruled out.`, evidence, actual, limitations);
  const scale = now / priceUsd;
  const lo = Math.min(now, ch.lowMin * scale), hi = Math.max(now, ch.highMax * scale);
  const ranged = { ...actual, rangeLowUsd: lo, rangeHighUsd: hi, windowDays: WINDOW_DAYS };
  const could = op === ">=" ? hi >= V * (1 - tol) : op === ">" ? hi > V : op === "<=" ? lo <= V * (1 + tol) : op === "<" ? lo < V : hi >= V * 0.85 && lo <= V * 1.15;
  if (could) return cant(ID, "MOVED_SINCE", `Data shows a ${basis} of ${usd(now)} now (${claim}), but over the last ${WINDOW_DAYS} days it ranged from ${usd(lo)} to ${usd(hi)}, so the claim may have been true when it was posted.`, evidence, ranged, limitations);
  return result(ID, { verdict: "contradicted", actual: ranged, reason: "NEVER_REACHED", explanation: `Data shows a ${basis} of ${usd(now)} now and a range of ${usd(lo)} to ${usd(hi)} over the last ${WINDOW_DAYS} days, so ${claim} was not true at any point in that window.`, evidence, limitations: [...limitations, `Only the last ${WINDOW_DAYS} days are compared; a claim about an earlier date cannot be settled.`] });
}

/**
 * R-AGE: "launched N hours ago", "N days old". Measured from the token's earliest listed pool (the mint can be older than
 * its first pool, so "older than" is provable and "younger than" needs the complete pool list).
 */
export function applyTokenAge(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-AGE" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  const np = noPool(ID, e); if (np) return np;
  if (!e.listing) return cant(ID, "EVIDENCE_UNAVAILABLE", "The token's pool list was not read.");
  const un = unavailable(ID, "listing", e.listing); if (un) return un;
  if (e.listing.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "The token's pool list is unavailable.");
  const evidence = ref("listing", e.listing);
  if (c.negated || c.value === null || c.value <= 0) return cant(ID, "AMBIGUOUS_CLAIM", "The claim has no usable age.", evidence);
  const { earliestCreatedAt, complete } = e.listing.data;
  if (!earliestCreatedAt) return cant(ID, "FIELD_MISSING", "No pool creation time was returned for this token.", evidence);
  const A = (Date.parse(e.now) - Date.parse(earliestCreatedAt)) / 3_600_000;
  if (!Number.isFinite(A) || A < -0.1) return cant(ID, "FIELD_MISSING", "The pool creation time is not usable.", evidence);
  const N = c.value, op = c.operator ?? "~";
  const pad = Math.max(0.3 * N, 0.5);
  const actual = { firstPoolAgeHours: Math.round(A * 100) / 100, firstPoolCreatedAt: earliestCreatedAt, poolListComplete: complete };
  const claim = `claim: ${op === ">=" || op === ">" ? "at least" : op === "<=" || op === "<" ? "at most" : "about"} ${hours(N)}`;
  const limitations = ["Age is measured from the token's earliest listed pool; the token's mint can be older than its first pool."];
  const older = `Data shows the earliest listed pool is ${hours(A)} old (${claim}).`;
  if (op === ">=" || op === ">") {
    return A >= N ? result(ID, { verdict: "supported", actual, reason: "OK", explanation: older, evidence, limitations })
      : cant(ID, "MINT_MAY_BE_OLDER", `${older} The mint itself may be older than its first pool, so a longer age cannot be ruled out.`, evidence, actual, limitations);
  }
  if (A > N + pad) return result(ID, { verdict: "contradicted", actual, reason: "TOKEN_OLDER", explanation: `${older} The token is older than claimed.`, evidence, limitations });
  if (op === "<=" || op === "<") {
    if (!complete) return cant(ID, "SCOPE_UNKNOWN", `${older} The pool list may be incomplete (a full page of 20), so an earlier pool cannot be ruled out.`, evidence, actual, limitations);
    return result(ID, { verdict: "supported", actual, reason: "OK", explanation: older, evidence, limitations });
  }
  // "about N ago"
  if (complete && Math.abs(A - N) <= pad) return result(ID, { verdict: "supported", actual, reason: "OK", explanation: older, evidence, limitations });
  return cant(ID, "BETWEEN_THRESHOLDS", `${older} That differs from the claim, but the mint can predate its first pool, so it is not treated as contradicted.`, evidence, actual, limitations);
}

/** R-GRAD: "graduated / migrated / bonded" for launchpad tokens, from Coingecko's launchpad details (any launchpad it indexes). */
export function applyGraduated(c: Claim, e: EvidenceSet): RuleResult {
  const ID = "R-GRAD" as const;
  const pre = precheck(ID, c, e); if (pre) return pre;
  if (!e.market) return cant(ID, "EVIDENCE_UNAVAILABLE", "Token market data was not read.");
  const un = unavailable(ID, "market", e.market); if (un) return un;
  if (e.market.state !== "ok") return cant(ID, "EVIDENCE_UNAVAILABLE", "Token market data unavailable.");
  const evidence = ref("market", e.market);
  const lp = e.market.data.launchpad;
  if (!lp) return cant(ID, "NO_LAUNCHPAD_DATA", "Coingecko reports no launchpad details for this token, so graduation cannot be read.", evidence);
  const wantGraduated = !c.negated;
  const actual = { graduated: lp.completed, graduationPct: lp.graduationPct, graduatedAt: lp.completedAt, movedToPool: lp.destinationPool };
  const state = lp.completed ? `Data shows the token graduated${lp.completedAt ? ` on ${lp.completedAt.slice(0, 10)}` : ""}.` : `Data shows the token has not graduated${lp.graduationPct !== null ? ` (bonding curve ${lp.graduationPct}% filled)` : ""}.`;
  const ok = lp.completed === wantGraduated;
  return result(ID, { verdict: ok ? "supported" : "contradicted", actual, reason: ok ? "OK" : "GRADUATION_MISMATCH", explanation: state, evidence, limitations: ["Launchpad details come from Coingecko and cover the launchpads it indexes."] });
}
