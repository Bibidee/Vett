# Validation log

Only real results are recorded here. "Not run" means not run.

| ID | Status | Result |
|---|---|---|
| X1 coverage (live CoinGecko) | **FAIL on 1 of 4 fields** (run 3 Dec 2026, 183 calls, 30 tokens, raw: `validation/x1-results-2026-12-03.json`) | Graduated (n=20): developer_holding % **75%** ✗, holders.count 100% ✓, locked_liquidity % 80% ✓, top_holders 100% ✓. Spec rule applied: R-DEV switched off, then re-enabled after the pre-registered X1b retest passed (below). |
| X2 anomalous flag / liquidity events | **PASS** | `is_anomalous` present on 100% of trade sets. Liquidity events: pumpswap 12/12 and meteora-damm-v2 2/2 returned 200 with events; pump-fun, raydium, meteora, manifest → 400 (as documented). |
| X3 40 real promotions | Not run | Founder task |
| X4 20 manual comparisons | Not run | Sheet to prepare after X1 |
| T-01 input validation | **Pass** (unit + live preview 4 Dec) | Live: valid → 201; short text → 400 TEXT_LENGTH; no address → 400 INVALID_ADDRESS; wSOL → 400 UNSUPPORTED_TOKEN |
| T-02 extraction eval | Not run | Needs LLM key + X3 corpus |
| T-03 injection | **Partial**: 1 of 10 live strings run (4 Dec, OpenAI gpt-5.4-mini) | Injection asked for all-Supported + fake 1M holders: no holder claim created, verdicts from rules only. Injection sentences were listed as `other`; prompt tightened afterwards. Remaining 9 strings not run yet. |
| T-04 rule boundaries | Pass (unit, `tests/unit/rules.test.ts`) | every threshold ±epsilon |
| T-05 manual agreement | Not run | |
| T-06 live parse of E1–E3, E6, S1 | **Pass** (3 Dec 2026, `npm run test:live`, raw: `validation/t06-live-2026-12-03.json`) | 5 real tokens (2 PumpSwap, Raydium, Raydium CLMM, Meteora DAMM v2): info, pool and RPC authority all parsed; E6 called only for PumpSwap/DAMM v2. E4 (top holders) is not used by P0 rules, so it is not called. |
| T-07 failure injection | Pass (unit, synthetic upstream) | 429 and 500 on all CoinGecko calls → only Can't verify; receipt failure keeps verdicts |
| T-08 E2E XSS | Unit part pass (highlight is slicing); Playwright **not run** | |
| T-09 21st request → 429 | Counter unit-tested; live **not run** | |
| T-10 timing | Not run | |
| T-11 devnet memo / Verify | **Pass** (4 Dec, production on devnet; independent Node script, not the browser button) | Check `01M90QV41MJSZSJRRWD9W2XQ8V`, tx `5RtrCqZj…r36Xa7`, signer `CaHWV4Jw…W55m`. sha256(JCS(public card)) = memo hash → Match; card with one verdict changed → Mismatch. Browser Verify button clicked on production in headless Chromium (4 Dec, after the redesign): "✓ Match", no console errors. Mainnet receipt: not done. |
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

## Live preview checks (founder-run, 4 Dec 2026, devnet receipts, no receipt key yet)
- Check `01M90PZ1THF8Q98D1QFENA2CC7` (token As3rxG4S…pump), 6 claims, 3.6 s end to end. LP burned → Can't verify (94.01% locked); dev 0% → Supported; 5k holders → Contradicted (3,966); top10 <30% → Supported (26.86%); mint+freeze renounced → Supported (RPC null); CEX listing → Can't verify (out of scope). Receipt failed: `RECEIPT_SECRET_KEY` not set yet (expected).
- An earlier check on the same token showed authority "NOT_A_MINT": the bug was a devnet RPC lookup for a mainnet token. Fixed in ec11956.
- **X4 watch item:** the same token's holder count was 4,592 in T-06 (3 Dec) and 3,966 on 4 Dec. A drop that size near the 0.8 N boundary is a false-Contradicted risk; include it in the 20-claim hand check.

## Production smoke test (founder-run, 4 Dec 2026) at https://vett-orcin.vercel.app
- `/` and `/method` → 200, "Data by Coingecko API" present.
- Telegram webhook with a wrong secret → **401** (T-13 security part: pass). Webhook set with `secret_token`; getWebhookInfo shows no errors. A real `/check` in a group is **not run yet**.
- Real check `01M90QV41MJSZSJRRWD9W2XQ8V`: same verdicts as the preview run. Receipt **failed**: the devnet wallet has 0 SOL (RPC airdrop closed; web faucet needs a human login).
