# RESEARCH — The State of Solana Shilling

Protocol: METHODOLOGY.md §B (pre-registered in commit `0c3ca32`, 4 Dec 2026 18:41 UTC). This file reports only measured results.

## Finding 1 — Token listings do not carry the claims that shills make (4 Dec 2026)
| Measure | Value |
|---|---|
| Tokens sampled (new pools p1–10, trending p1–5, top volume p1–10) | 394 |
| With a listing description ≥ 20 chars | 212 (54%) |
| With at least one checkable onchain claim candidate | **0 of 212** (Wilson 95% CI 0–1.8%) |
| Descriptions mentioning liquidity / holders / burn / tax at all | 18 — all descriptive, none a checkable claim |
| Coingecko calls used | 419 sweep + 212 audit |

Raw frame: `research/frame.jsonl` (every sampled token, eligible or not); keyword audit: `research/screen-audit.txt`.

**What this shows.** The claims Vett checks ("LP burned", "dev holds 0%", "5k holders", "renounced") are absent from the official-looking listing text on aggregators, so they live in the social channels where promotions spread (Telegram groups, X). That is the gap Vett targets: aggregators describe tokens; promoters make claims elsewhere, and nobody checks those claims against the data.

**What it does not show.** Nothing about how accurate social promotions are. That needs the social corpus (OWNER_ACTIONS.md, item 2). Until it exists, the Shill Ledger's "Collected public promotions" cohort is empty and every rate shown elsewhere comes from builder tests or user submissions, labelled as such.

## Finding 2 — Coverage of the evidence Vett relies on (3 Dec 2026, X1/X1b)
On 20 graduated tokens: holder count 100%, top holders 100%, locked-liquidity 80%, developer holding 75% (all 5 misses non-memecoins); pre-registered retest on 40 launchpad memecoins: developer data 40/40. Liquidity events returned only for PumpSwap and Meteora DAMM v2 pools, as documented. Details: VALIDATION.md.

## Finding 3 — Locked-liquidity % can mislead on drained pools (4 Dec 2026)
Three PumpSwap pools in the X1 sample each had one liquidity removal of $129k–$206k on 3 Dec; their reserves fell to about $0.000001 and Coingecko's locked-liquidity figure for them is 100%. The figure is a share of the LP that still exists, so "100% locked" can describe an emptied pool. Rules 2.0.0 therefore abstain on pools under $1,000 of reserve and after recent removals (AUDIT.md A-03).

## Evaluation status
| Metric (METHODOLOGY §B6) | Status |
|---|---|
| Extraction precision / recall (LLM vs patterns) on ≥ 50 held-out claims | **Not run**: needs the social corpus |
| Verdict agreement on ≥ 20 decided claims (X4) | **Not run**: same |
| Adversarial regression suite | Pass: 0 critical false definitive verdicts (tests/unit/patterns.test.ts, rules.test.ts, golden.test.ts) |
| Independent human review | Not done (OWNER_ACTIONS.md) |
