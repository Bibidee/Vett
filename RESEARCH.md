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

## Finding 3 — Locked-liquidity % can mislead on drained pools (4 Dec 2026, reproduced)
Three PumpSwap pools in the X1 sample each had one liquidity removal of $129k–$206k on 3 Dec; their reserves fell to about $0.000001 and Coingecko's locked-liquidity figure for them is 100%. The figure is a share of the LP that still exists, so "100% locked" can describe an emptied pool.

**Reproduction** (`npx tsx scripts/research/drained.ts <pools>`, output `research/drained-pools-2026-12-04.json`). Each removal was read from Coingecko and then confirmed independently on Solana mainnet RPC (`getTransaction`, finalized, `meta.err = null`):

| Pool | Reserve (USD) | Locked % | Removal (Coingecko USD) | Block time (RPC) | Transaction |
|---|---|---|---|---|---|
| Solve / SOL `H7YSSMLe…7hTU` | 0.00000095 | 100 | 206,064 | 2026-12-03 05:37:10Z | [UUVD5Kgh…](https://solscan.io/tx/UUVD5KghimzWZ8utLzmFQzytqxRnMHSWz6nqpCd5N6mwk18oKUZkUZfGRgyKtKezBYS3o4YGZkEtG7kfCpLK6vm) |
| Qern / SOL `9FQtFpHU…FxKyA` | 0.0063 | 100 | 128,899 | 2026-12-03 06:33:24Z | [2F2bdLZF…](https://solscan.io/tx/2F2bdLZF6779uiwcWEeaiWMSK1rR8XaidgbfkaV9WpRQocWJWLWfudeFMR2XKh2krXeX3eDDa4iemvj39VNyDBU5) |
| Buffett / SOL `2SMJZiay…bwnD` | 0.0000011 | 100 | 155,690 | 2026-12-03 06:33:22Z | [2E5UUERC…](https://solscan.io/tx/2E5UUERCBB5K73XMKfXvSBDrdZdGyD4uya5i4J5t3WmZCwyM2x5o87uzQLyTRxTvuF4SNPn5NWNf7TPR72vNkvvo) |

**What Vett does with it.** A demo check on the Solve token (`DQp7BTxM…Jsus`, builder-written text, labelled DEMO on the card) gives: "LP locked 100%" → Can't verify (`POOL_EMPTY_OR_UNKNOWN`, reserve < $1,000), "no LP removed" → Contradicted (one removal, $206,063.51), "mint and freeze renounced" → Supported, "5k holders" → Contradicted (21 holders). Cards: [01M91A4BK1E052G4WBH3CCFEY5](https://vett-orcin.vercel.app/c/01M91A4BK1E052G4WBH3CCFEY5) (rules 2.0.0) and its re-check [01M91AHX976YQP6Z4ENYVV5HVZ](https://vett-orcin.vercel.app/c/01M91AHX976YQP6Z4ENYVV5HVZ) (rules 2.1.0, same verdicts); history at [/p/01M91A4BK1E052G4WBH3CCFEY5](https://vett-orcin.vercel.app/p/01M91A4BK1E052G4WBH3CCFEY5). Both receipts are finalized on devnet; `node scripts/verify-receipt.mjs 01M91A4BK1E052G4WBH3CCFEY5` → FINALIZED. Scope: three pools, one day, one DEX; this shows the failure mode exists, not how common it is.

## Evaluation status
| Metric (METHODOLOGY §B6) | Status |
|---|---|
| Extraction precision / recall (LLM vs patterns) on ≥ 50 held-out claims | **Not run**: needs the social corpus |
| Verdict agreement on ≥ 20 decided claims (X4) | **Not run**: same |
| Adversarial regression suite | Pass: 0 critical false definitive verdicts (tests/unit/patterns.test.ts, rules.test.ts, golden.test.ts) |
| Independent human review | Not done (OWNER_ACTIONS.md) |
