# Validation log

Only real results are recorded here. "Not run" means not run.

| ID | Status | Result |
|---|---|---|
| X1 coverage (live CoinGecko) | **Not run** | Needs `CG_PRO_API_KEY`. Run `npm run x1`, paste `x1-results.json` summary here. |
| X2 anomalous flag / liquidity events | **Not run** | Same run. |
| X3 40 real promotions | Not run | Founder task |
| X4 20 manual comparisons | Not run | Sheet to prepare after X1 |
| T-01 input validation | Pass (unit, `tests/unit/input.test.ts`) | 5 cases |
| T-02 extraction eval | Not run | Needs LLM key + X3 corpus |
| T-03 injection | Partly: span-substring + schema checks pass in unit tests; live LLM test **not run** | |
| T-04 rule boundaries | Pass (unit, `tests/unit/rules.test.ts`) | every threshold ±epsilon |
| T-05 manual agreement | Not run | |
| T-06 live parse of E1–E4, E6 | Not run | Needs key |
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
