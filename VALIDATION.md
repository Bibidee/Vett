# Validation log

Only real results are recorded here. "Not run" means not run.

Current status: 5 Dec 2026, rules **2.2.0**. Founder-run unless stated; nothing here is independent.

| ID | Status | Evidence |
|---|---|---|
| X1 coverage | FAIL on dev holding (75%), resolved by X1b | see below |
| X1b dev-holding retest (pre-registered) | **Pass** 40/40 | below |
| X2 events / anomalous flag | **Pass** | below |
| X3 40 real promotions | **Blocked** (owner): listing descriptions held 0/212 checkable claims (RESEARCH.md, Finding 1); social corpus needed | OWNER_ACTIONS #2 |
| X4 / T-05 20 manual comparisons | **Blocked** on X3 | annotation sheet ready: `research/annotation-sheet.csv` |
| T-01 input validation | **Pass** | unit (input.test) + e2e (400/413/404) + production |
| T-02 extraction eval (P/R) | **Blocked** on X3 | method fixed in METHODOLOGY §B6 |
| T-03 injection / adversarial | **Pass** (unit) | 19 adversarial extraction cases (patterns.test), guard tests (openai.test), live injection run (4 Dec): no fake claim |
| T-04 rule boundaries | **Pass** | rules.test (every bound ± epsilon, both freshness directions); golden.test pins 2.0.0 behaviour (record), 2.1.0 (R-LIQ-LOCK) and 2.2.0 (R-MCAP, R-AGE, R-GRAD: 22 cases) |
| T-06 live parse | **Pass** | 3 Dec (v1 parser); v2 parser exercised live by production checks on 4 Dec |
| T-07 failure injection | **Pass** | check.test: 429/500 on every Coingecko call → only Can't verify |
| T-08 XSS E2E | **Pass** | Playwright desktop + mobile: payload rendered as text, no script ran |
| T-09 rate limit | **Pass** (unit) | atomic counter under 21 concurrent hits on Postgres (check.test); live 21st request not run |
| T-10 timing | **Pass** | production, 4 checks: verdicts 2.0–4.6 s (median 2.9 s); receipt finalized 4.1–6.2 s (target median ≤ 8 s) |
| T-11 receipt + Verify | **Pass on devnet** | v2 receipt `01M914DSB8S5G6DQPJFM37J4KH`: CLI 12/12 steps FINALIZED; v1 receipt `01M90QV41MJSZSJRRWD9W2XQ8V`: 11/11 FINALIZED; verify.test: tampered/failed/wrong signer/wrong network/wrong program → Mismatch. **Mainnet: blocked** (OWNER_ACTIONS #1) |
| T-12 wording | **Pass** (automated) | unit assertion: no "scam"/"rug" in any rule output; human checklist not run |
| T-13 real Telegram group | **Partly passed; the group test is the owner's** | 5 Dec: the owner used the bot in a private chat: `/start`, the buttons, `/check <address>` returned the real case file. Webhook auth 401 on a bad secret, update dedupe, menu and callbacks tested against the real route with a fake Telegram (telegram-route.test). The Vett group and `/check` as a reply remain OWNER_ACTIONS #4 |
| T-14 secrets | **Pass** | gitleaks 8.30.0 (scoped allowlist) full history clean; production client bundles: 0 hits for 7 secrets |
| T-15 independent users | **Blocked** (owner) | OWNER_ACTIONS #5 |
| Receipt concurrency | **Pass** | 10 concurrent ensureReceipt → 1 broadcast (Postgres) |
| Migrations | **Pass** | PGlite: fresh + v1→v2 upgrade with live-like rows; production applied 1, 2 (build log 4 Dec) |

| T-11b mainnet receipt | **Pass** | 5 Dec: `01M92DTT2EBVP62N596RZW485N` (tx `4smNchhK…PidA4k`) and `01M92DSYSMDRQCRKKHA0HKJ0MY` (tx `4D3qE2oN…nhDQ`): CLI 12/12 FINALIZED on mainnet genesis; browser "Break it": untouched verifies, 4 tampers caught |
| T-16 wallet case files | **Pass** (automated), real extension not tested | wallet.test (parsing, pricing, partial-RPC refusal), e2e (picker, validation, dialog), live reads of three real public wallets (500–1,700 ms); a wallet extension in a real browser is OWNER_ACTIONS #5 |
| T-17 rules 2.2.0 live | **Pass** | 5 Dec on production with the real extractor: market cap, age and graduation checked on 3 real tokens; the user's real sentence ("the other variant … at 1 million") gets no verdict |
| T-18 links and pools | **Pass** | resolve.test; production: a pool-address link, a Pump.fun link plus a pool link for the same token, a link in the address field, and a non-token address (refused) |
| T-19 accessibility | **Pass** (automated) | axe-core 4.14: 0 violations on 7 pages × desktop and mobile (validation/axe-2026-12-05.json); no manual screen-reader test |

Totals: **253** unit/integration tests and **22** Playwright tests, all passing (5 Dec 2026). Fixtures are synthetic (built from documented response shapes) unless marked live.

## History (rules 1.0.0 era, kept for the record)
## X1 notes (founder-run)
- All 5 graduated tokens lacking developer data were non-memecoins: 3 tokenized stocks (BRK.Bx, NVDAx, SPCXx), USDG, and a USDT look-alike. All 15 graduated launchpad memecoins had it. The gate was still applied as written; re-enabling R-DEV is an owner decision.
- New-pool cohort: holders and top holders 0% (bonding-curve tokens). Expected; most of those return Can't verify.
- **Risk for X4 (resolved 4 Dec, AUDIT A-03):** 3 PumpSwap pools reported locked ≈ 0.0000000005%. Investigation: each was drained on 3 Dec ($129k–$206k removals; reserve now ≈ $0.000001) and now reports 100% locked. Rules 2.0.0 abstain on such pools.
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

## Production smoke test (founder-run, 4 Dec 2026) at https://the-vett.vercel.app
- `/` and `/method` → 200, "Data by Coingecko API" present.
- Telegram webhook with a wrong secret → **401** (T-13 security part: pass). Webhook set with `secret_token`; getWebhookInfo shows no errors. A real `/check` in a group is **not run yet**.
- Real check `01M90QV41MJSZSJRRWD9W2XQ8V`: same verdicts as the preview run. Receipt **failed**: the devnet wallet has 0 SOL (RPC airdrop closed; web faucet needs a human login).
