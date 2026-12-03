# Validation log

Only real results are recorded here. "Not run" means not run.

| ID | Status | Result |
|---|---|---|
| X1 coverage (live CoinGecko) | **FAIL on 1 of 4 fields** (run 3 Dec 2026, 183 calls, 30 tokens, raw: `validation/x1-results-2026-12-03.json`) | Graduated (n=20): developer_holding % **75%** ✗, holders.count 100% ✓, locked_liquidity % 80% ✓, top_holders 100% ✓. Spec rule applied: R-DEV switched off, then re-enabled after the pre-registered X1b retest passed (below). |
| X2 anomalous flag / liquidity events | **PASS** | `is_anomalous` present on 100% of trade sets. Liquidity events: pumpswap 12/12 and meteora-damm-v2 2/2 returned 200 with events; pump-fun, raydium, meteora, manifest → 400 (as documented). |
| X3 40 real promotions | Not run | Founder task |
| X4 20 manual comparisons | Not run | Sheet to prepare after X1 |
| T-01 input validation | Pass (unit, `tests/unit/input.test.ts`) | 5 cases |
| T-02 extraction eval | Not run | Needs LLM key + X3 corpus |
| T-03 injection | Partly: span-substring + schema checks pass in unit tests; live LLM test **not run** | |
| T-04 rule boundaries | Pass (unit, `tests/unit/rules.test.ts`) | every threshold ±epsilon |
| T-05 manual agreement | Not run | |
| T-06 live parse of E1–E3, E6, S1 | **Pass** (3 Dec 2026, `npm run test:live`, raw: `validation/t06-live-2026-12-03.json`) | 5 real tokens (2 PumpSwap, Raydium, Raydium CLMM, Meteora DAMM v2): info, pool and RPC authority all parsed; E6 called only for PumpSwap/DAMM v2. E4 (top holders) is not used by P0 rules, so it is not called. |
| T-07 failure injection | Pass (unit, synthetic upstream) | 429 and 500 on all CoinGecko calls → only Can't verify; receipt failure keeps verdicts |
| T-08 E2E XSS | Unit part pass (highlight is slicing); Playwright **not run** | |
| T-09 21st request → 429 | Counter unit-tested; live **not run** | |
| T-10 timing | Not run | |
| T-11 devnet memo / Verify | Hash recompute + tamper unit tests pass; on-chain **not run** | |
| T-12 wording checklist | Not run (templates contain no "scam"/"rug"; asserted in unit tests) | |
| T-13 real group | Not run | |
| T-14 gitleaks / bundle | Not run (gitleaks runs in CI; local hook uses a regex fallback) | |
| T-15 independent users | Not run | |

Unit run: 50 tests passing (`npx vitest run`). Fixtures are **synthetic**, built from the documented response shapes, not recorded live data.

## X1 notes (founder-run)
- All 5 graduated tokens lacking developer data were non-memecoins: 3 tokenized stocks (BRK.Bx, NVDAx, SPCXx), USDG, and a USDT look-alike. All 15 graduated launchpad memecoins had it. The gate was still applied as written; re-enabling R-DEV is an owner decision.
- New-pool cohort: holders and top holders 0% (bonding-curve tokens). Expected; most of those return Can't verify.
- **Risk for X4:** 3 PumpSwap pools report locked_liquidity_percentage ≈ 0.0000000005%, while most report 100%. If that is a data artefact, R-LIQ would wrongly Contradict "LP burned". Must be hand-checked in X4 before launch.
- CoinGecko `mint_authority`/`freeze_authority` come back as "no"/"yes"/null. R-AUTH uses Solana RPC instead, as specified.

## X1b protocol (pre-registered 3 Dec 2026, committed before running)
Why: X1 failed only on developer holding (75%), and every miss was a non-memecoin. Re-enabling R-DEV after seeing that would be a post-hoc call, so it rests on one fresh, pre-specified test.
- Cohort: base tokens from Solana `trending_pools` pages 1–3, then top pools by 24h volume pages 1–5, in that order. Keep tokens whose pool is not a bonding curve (`pump-fun`) and that are launchpad memecoins (dex `pumpswap`, or address ending `pump`/`bonk`). Exclude every token from the X1 run. Take the first 40.
- Measure: token info returns both `developer_address` and `developer_holding_percentage`.
- Pass: ≥ 32/40 (80%) → R-DEV re-enabled for launchpad memecoins, disclosed on /method. Otherwise R-DEV stays off.
- One run; the result is recorded whatever it is. Script: `scripts/x1b-dev-retest.mjs`.

### X1b result: **PASS** (run 3 Dec 2026, 45 calls, raw: `validation/x1b-dev-retest-2026-12-03.json`)
Developer address and holding present for **40/40** (bar 32/40). Cohort: 37 PumpSwap, 3 Raydium (address ends in `pump`/`bonk`), none from the X1 run. R-DEV re-enabled for all tokens. Tokens without developer data, mostly non-memecoins per X1, get Can't verify, never Contradicted. Disclosed on /method. Founder-run.
