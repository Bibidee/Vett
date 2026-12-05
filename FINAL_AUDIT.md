# FINAL_AUDIT — 4–5 Dec 2026

Baseline `a6d85b5` → this report. Production: https://the-vett.vercel.app (rules 2.2.0, receipts v2 on mainnet). §1–14 are the 4 Dec report plus the validation pass; §15 records what changed on 5 Dec. Every "Passed" below has a test or a reproducible live check; anything else is marked Partial or Blocked.

## 1. Initial findings
26 confirmed findings (AUDIT.md): 5 critical (A-01 claim-blind liquidity rule; A-02 lock read as burn; A-03 drained pools read 100% locked; A-04 lost negation; A-05 promises asserted), 11 high, 8 medium, 2 low.

## 2. Remediations (key commits)
| Area | Commit(s) | Files |
|---|---|---|
| Audit | `53fb2f2` | AUDIT.md, EXECUTION.md |
| Rules 2.0.0, semantic analysis, strict evidence, token identification, rule registry | `147df47`, `1597b72`, `193ecb5` | lib/rules/*, lib/extract/*, lib/evidence/*, lib/input.ts |
| Migrations, SQL store, promotions/provenance/visibility, receipt v2 lease, Telegram dedupe, budgets, Ledger v2, recheck API | "Phase 2" commit `d0246d9` | lib/db/*, lib/store.ts, lib/check.ts, lib/security.ts, lib/ledger.ts, app/api/* |
| Strict verification (browser + CLI), receipt UI, Claim History, disclosure | `b9055a5` | lib/verify.ts, lib/signers.ts, scripts/verify-receipt.mjs, components/*, app/p/[id] |
| Research protocol, attribution | `0c3ca32` | METHODOLOGY.md |
| Research sweep 1 | `6e603e8` | RESEARCH.md, research/* |
| E2E + CI, gitleaks | `7052381`, `7110f70` | tests/e2e, .github/workflows/ci.yml, .gitleaks.toml |
| Validation: fail-closed verifier, R-LIQ-LOCK 2.1.0 exact scope | `4888f15` | lib/verify.ts, lib/rules/liq.ts, lib/evidence/index.ts, tests |
| Validation: scoped gitleaks allowlist (gitleaks 8.30.0) | `03f752d` | .gitleaks.toml, .gitleaksignore, ci.yml |
| Validation: corpus import + scoring pipeline (amendment A2), drained-pool reproduction | `bfe6af0`, `2d122a7` | lib/research.ts, scripts/research/*, research/*, RESEARCH.md, DEMO.md |
| Validation: axe-core accessibility fixes | `e51acc7` | app/globals.css, components/LedgerCharts.tsx, app/method/page.tsx |

`git log --oneline a6d85b5..HEAD` lists every change.

## 3. Test commands and results (4 Dec 2026; current totals in §15)
| Command | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx vitest run` | **170 passed** (Postgres via PGlite; incl. fail-closed verifier, exact-scope lock rule, golden 2.1.0, corpus import/scoring) |
| `npx playwright test --trace off` | **12 passed** (desktop + mobile) |
| `npm run build` | ok |
| `npm audit --omit=dev --audit-level=high` | pass (6 moderate transitive, 0 high/critical) |
| gitleaks 8.30.0 with the scoped allowlist, full history | no leaks |
| GitHub Actions on `2d122a7` | gitleaks ✓, test job (typecheck, unit, build, audit, e2e) ✓ |
| `node scripts/a11y-axe.cjs <prod> out.json` (axe-core 4.14.1, WCAG 2.0–2.2 A/AA tags, 5 pages × desktop + mobile) | before fix: 7 violations on 21 nodes (contrast, one unfocusable scroll region); after `e51acc7`: **0** (validation/axe-2026-12-04*.json) |

## 4. Live deployment verification
- Migrations 1 and 2 applied to production Neon (build log 4 Dec).
- Production check `01M914DSB8S5G6DQPJFM37J4KH`: v2 card, OpenAI extraction plus guard ("LP burned?" → NOT_ASSERTED), multi-pool abstention, receipt **finalized**.
- Drained pool (`DQp7BT…`): "LP locked" / "100% locked" → Can't verify (POOL_EMPTY_OR_UNKNOWN); "no LP removed" → Contradicted by a real $206k removal.
- Timing (4 checks): verdicts 2.0–4.6 s (median 2.9 s); receipt finalized 4.1–6.2 s.
- Telegram webhook: bad secret → 401.
- Drained-pool reproduction (Finding 3): three removals read from Coingecko and confirmed on mainnet RPC (finalized, `meta.err = null`), research/drained-pools-2026-12-04.json; demo card `01M91A4BK1E052G4WBH3CCFEY5` and its rules-2.1.0 re-check `01M91AHX976YQP6Z4ENYVV5HVZ` give the same verdicts.
- Token-2022: live `getAccountInfo` on PYUSD (`2b1kV6Dk…GXo`) parses as program token-2022 with its extensions and both authorities "set"; BONK parses as spl-token with both authorities null.

## 5. Receipt verification links
- v2: `node scripts/verify-receipt.mjs 01M914DSB8S5G6DQPJFM37J4KH` → 12/12 PASS, FINALIZED · https://solscan.io/tx/44fJZFaW4xaaCKfX7Y6xSjwLQJcFrsPNeRqXhvyyFquCzgy3fqLHRtQBK3JQpwVxX4ynF2pX3qqS1RNMgZZXvUCW?cluster=devnet
- v1 (backward compatibility): `01M90QV41MJSZSJRRWD9W2XQ8V` → 11/11 PASS, FINALIZED · https://solscan.io/tx/5RtrCqZjHne4HzADhX3SNXi9yVnRUxhw9bc6s43gnzrUAxJ9DgNLCnNa7nNW3YrvWmGDiFDF5fuiUGvsq4r36Xa7?cluster=devnet
- Drained-pool demo: `node scripts/verify-receipt.mjs 01M91A4BK1E052G4WBH3CCFEY5` → FINALIZED (devnet tx 5XYJLHPr…T1LV).
- **Mainnet (5 Dec 2026, receipt wallet funded with 0.003 SOL):** `node scripts/verify-receipt.mjs 01M92DTT2EBVP62N596RZW485N` → 12/12 PASS, FINALIZED, tx `4smNchhKM1p6TkLxBvW2vA8xC3WHXu8fPoJm7WYDmvXQNhuhWkBdpUyvCE4ysgvYDNHELo46wcixuUkUD5PidA4k` (drained-pool recheck, rules 2.1.0) · https://solscan.io/tx/4smNchhKM1p6TkLxBvW2vA8xC3WHXu8fPoJm7WYDmvXQNhuhWkBdpUyvCE4ysgvYDNHELo46wcixuUkUD5PidA4k · and `01M92DSYSMDRQCRKKHA0HKJ0MY` (builder test, unlisted) → FINALIZED, tx `4D3qE2oN…nhDQ`. No devnet receipt is described as mainnet anywhere.

## 6. Research dataset and results
Protocol pre-registered (`0c3ca32`). Sweep 1: 394 tokens sampled; 212 descriptions; **0 eligible** (Finding 1, 95% CI 0–1.8%); screen audited, not changed (amendment A1). Social corpus, extraction P/R and verdict agreement: **not measured** (blocked on OWNER_ACTIONS #2–3). Findings 2–3 (coverage; drained-pool locked %) measured; Finding 3 reproduced with RPC confirmation. The import (`scripts/research/import.ts`) and scoring (`scripts/research/score.ts`) pipeline is ready and tested on synthetic rows only (amendment A2); it has produced no research number.

## 7. API expenditure and performance
Coingecko: 4–8 calls per check (8 only with ≥ 150 removal events); research sweep 419 + audit 212 calls; X1/X1b 228. Daily budgets: 500 checks, 1,000 LLM calls, 300 receipts. Receipt cost 0.000005 SOL each; ≤ 6 broadcasts per check.

## 8. Security review
SECURITY.md. No secret in the repo, its history or the client bundles (T-14). Webhook auth, schema validation, dedupe, size caps, budgets, constant-time compares, XSS-safe rendering (E2E), privacy defaults (Telegram unlisted).

## 9. Remaining limitations
- No social research corpus; no independent reviewer or users; no real-group Telegram test (private chat tested by the owner; see §15).
- Coingecko API terms unread (Cloudflare challenge); exports exclude raw values as a precaution.
- Card removal/redaction is a manual operator action (delete rows; the onchain hash stays). No self-service removal flow.
- Token confirmation is shown on ambiguity and on the card (name, logo, mint), not as a mandatory step for every check.
- No linter configured; no external security audit; 6 moderate transitive advisories (web3.js v1).
- Ledger aggregation loads up to 5,000 cards in memory (disclosed on the page); fine at hackathon scale.

## 10. Owner-action blockers
OWNER_ACTIONS.md (current list; the mainnet funding item is done).

## 11. Score against the 100-point rubric (evidence only)
| Criterion | Max | Score | Why not full |
|---|---|---|---|
| Verification correctness | 25 | 20 | All P0 correctness work implemented and tested; the 50%-share shortcut is gone (exact token-wide bounds or abstain); no measured agreement on real promotions (X4/T-02) |
| Product differentiation | 15 | 10 | Claim-level checks, Claim History, provenance and Ledger shipped; no demonstrated independent usage yet |
| Coingecko integration | 15 | 13 | Central to every rule; documented endpoints, budgets, attribution per guide; licence terms unconfirmed |
| Original research and empirical validation | 15 | 5 | Pre-registered protocol, an honest null finding, coverage and drained-pool findings; no social corpus, no P/R, no agreement metrics |
| Security and reliability | 10 | 9 | Comprehensive controls and tests; no external audit; moderate advisories |
| Solana receipt integrity | 10 | 9 | v2 binding, strict 12-step verification, leased sending, real finalized receipts on devnet and mainnet; no external audit of the verifier |
| UI, UX, accessibility | 5 | 5 | axe-core: 0 automated WCAG A/AA violations on 5 pages × 2 viewports after fixes; E2E on mobile. Caveat: no manual screen-reader test and no independent usability test |
| Documentation and presentation | 5 | 4 | Complete doc set; demo video not recorded |
| **Total** | **100** | **75** | A 100/100 needs the blocked items: mainnet receipt, the social corpus with measured agreement, and independent users |

## 12. Traceability matrix
| Directive § | Requirement | Implementation | Acceptance test | Status |
|---|---|---|---|---|
| 3 | Audit, AUDIT.md, EXECUTION.md | AUDIT.md, EXECUTION.md | probe test + live calls | Passed |
| 4.1 | Claim-specific liquidity % | lib/rules/liq.ts applyLiqLock | rules.test "R-LIQ-LOCK", golden | Passed |
| 4.2 | Burn / lock / permanent / duration / removals split; drained pools | liq.ts, types | rules.test, live DQp7BT… | Passed |
| 4.3 | Semantic claims (offsets, operator, negation, modality, scope, tokens, ambiguity), both extractors evaluated | lib/extract/* | patterns.test (19 adversarial), openai.test guard | Partial: unit-evaluated; corpus P/R blocked |
| 4.4 | Symmetric freshness, timestamps | rules/util.ts, coingecko.ts iso(), collector `now` after reads | rules.test 24 h boundary, evidence.test | Passed |
| 4.5 | Dev vs team scope | rules/dev.ts, analyze.ts subjectOf | rules.test, patterns.test | Passed |
| 4.6 | Authority hardening incl. Token-2022 | evidence/rpc.ts, rules/auth.ts | evidence.test, rules.test | Passed (Token-2022 by fixture, not a live token) |
| 4.7 | Strict parsing, identity | coingecko.ts num/pct/count/iso, parsePool(mint) | evidence.test | Passed |
| 4.8 | Pagination completeness, pool scope | evidence/index.ts fetchRemovals, mainPoolShare | evidence.test collector | Passed |
| 4.9 | Token identification | lib/input.ts, NOT_A_MINT | input.test, e2e, live | Passed |
| 5 | Verdict transparency, rule registry | card fields, registry.ts | golden.test | Passed |
| 6 | Receipt v2, strict verify (fails closed), signer registry, states, script, v1 compat | card.ts, verify.ts, signers.ts, check.ts | verify.test (fail-closed cases), CLI on 5 real receipts incl. 2 mainnet | Passed |
| 7 | Leases, idempotency, no GET sends, Telegram dedupe, size caps, budgets, migrations | store-sql.ts, check.ts, routes, security.ts, migrations.ts | check.test concurrency, migrations.test, e2e 413 | Passed |
| 8 | Promotion records, provenance, privacy, unlisted, disclosure | migration 2, store, HomeForm, telegram route | check.test unlisted exclusion, e2e | Partial: no self-service removal flow; terms unconfirmed |
| 9 | Claim History, recheck, diff states | lib/history.ts, /p/[id], recheck API | history.test, e2e recheck | Passed (manual rechecks; no scheduled monitoring) |
| 10 | Ledger dedupe, cohorts, filters, denominators, CI, export | lib/ledger.ts, /ledger, /api/ledger | ledger.test | Passed |
| 11 | Original research (100–300 promotions, ≥ 50 annotated, agreement) | METHODOLOGY §B (A0–A2), scripts/research/{frame,import,score,drained}.ts, RESEARCH.md | Findings 1 and 3 reproducible; research.test (pipeline) | Blocked (corpus); pipeline ready |
| 12 | Coingecko excellence, attribution | evidence/*, README table, attribution | — | Partial: terms page unread |
| 13 | UX: token confirm, loading ≠ zero, a11y, responsive | HomeForm, CountUp, CardView | e2e desktop + mobile; axe 0 violations | Passed (automated); independent usability test blocked (owner) |
| 14 | Telegram primary channel, threaded replies, ≥ 20 testers | telegram route | unit + 401 smoke | Blocked (real groups, testers) |
| 15 | Comprehensive tests, CI | tests/*, ci.yml | CI green | Passed |
| 16 | Documentation set | README, AUDIT, EXECUTION, VALIDATION, DECISIONS, PROGRESS, DEMO, ARCHITECTURE, METHODOLOGY, SECURITY, RESEARCH | — | Passed |
| 17 | Submission package | README, DEMO.md, screenshots | — | Partial: video + submission by owner |

## 13. Skeptical-judge review (done before writing this report)
- *"Is any definitive verdict reachable from ambiguous input?"* No: precheck blocks non-asserted, ambiguous and other-token claims before any rule runs (rules.test).
- *"Could a drained pool still show Supported?"* No: reserve < $1,000 abstains, and recent removals abstain (live case verified).
- *"Can someone forge a receipt by copying a memo?"* No: signer registry plus the signer bound in the card, transaction success and cluster checks (verify.test).
- *"Can traffic make Vett spend unboundedly?"* No: budgets, per-IP limits, ≤ 6 broadcasts per check, no sends on GET.
- *"Are founder tests inflating the Ledger?"* No: cohorts separate them, the default view labels them, and the research cohort is empty and says so.
- *"Is the research inflated?"* No: the only corpus result is a null finding, published with its CI and screen audit.

## 14. Final validation pass (4 Dec 2026)
| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Verifier fails closed | Done. No transaction metadata → *unavailable*; `meta.err` set → *mismatch*; v2 card without seal → *mismatch*; commitment not confirmed/finalized or status error → *unavailable*. Never "verified" by default. | `4888f15`; tests/unit/verify.test.ts |
| 2 | No token-wide lock inferred from one pool's share | Done. R-LIQ-LOCK 2.1.0 computes the exact interval [s·L, s·L + (1−s)·100] over all listed pools; decides only if the whole interval is on one side; abstains when the pool list may be incomplete (a full page of 20). | `4888f15`; rules.test, golden.test (2.1.0); METHODOLOGY A0 |
| 3 | gitleaks allowlist scoped | Done. Requires both a Base58 32–44 char value and a fixture/research/docs/signer-registry path; app code scanned without exception (one fingerprinted public mint). | `03f752d`; CI gitleaks ✓ |
| 4 | Partial/Blocked review | Done. Re-assessed every row; §11–12 updated. 13 (a11y) moved to Passed (automated). 6, 8, 12, 17 stay Partial; 11, 14 stay Blocked, each for an owner action. | this file |
| 5 | CSV import workflow | Done. Template, validation, redaction, screening, split, dry run, submit, run log, scoring. | `bfe6af0`; research.test.ts; METHODOLOGY A2 |
| 6 | Run research on the corpus | **Not done: no corpus has been provided.** No precision, recall or agreement number exists, and none is estimated. | RESEARCH.md "Evaluation status" |
| 7 | Mainnet, Telegram groups, API terms, usability | **Blocked (owner):** mainnet signer 0 SOL; real-group test needs a group admin; the Coingecko API terms page sits behind a browser check (not bypassed); usability needs independent people. | OWNER_ACTIONS.md #1–#8 |
| 8 | Drained-pool reproduction + demo | Done. RPC-confirmed, demo card and re-check, receipts finalized. | `2d122a7`; RESEARCH.md Finding 3; DEMO.md backup case |
| 9 | FINAL_AUDIT updated with verifiable evidence | Done (this section, §3–6, §11–12). | — |

## 15. Since the validation pass (5 Dec 2026)
| Area | What changed | Evidence |
|---|---|---|
| Receipts | Receipt wallet funded; production switched to mainnet. Two receipts verified FINALIZED by the CLI against Solana directly; the in-browser verifier works on mainnet through a read-only RPC relay (three read methods) because public mainnet RPC refuses browsers. | `01M92DTT2EBVP62N596RZW485N`, `01M92DSYSMDRQCRKKHA0HKJ0MY`; VALIDATION T-11b; e2e relay allowlist test |
| Rules 2.2.0 | R-MCAP (market cap / FDV, judged against the 7-day range), R-AGE (token age from the earliest listed pool), R-GRAD (launchpad graduation). Existing rules unchanged; METHODOLOGY amendment A3 written before any corpus item. | golden.test (22 new cases), market-extract.test, live production checks on 3 tokens (VALIDATION T-17) |
| Extraction | A bare "1 million" is not a market cap; sentences about "the other variant / the original" are ambiguous; text with no onchain claims shows "nothing checkable" and off-chain statements are no longer counted as claims tested. | tests; the user's real sentence on production |
| Links | Token or pool addresses inside pasted links are resolved to the token; several addresses for one token are one token; venue label (launched on / trades on / graduated). | resolve.test; production runs (VALIDATION T-18) |
| Wallet | Read-only wallet connect (Wallet Standard), holdings, token case files, `/check <address>` case file in Telegram. | wallet.test, telegram-route.test, e2e |
| Telegram | `/start` menu with three inline buttons and callbacks; the production webhook only delivered `message` (button presses would never have arrived) and now also delivers `callback_query` and points at the production URL; every Can't verify line says why. | tgbot.test, telegram-route.test (real route, fake Telegram), telegram-setup.test; the owner confirmed `/start`, buttons and `/check <address>` in a private chat |
| Design and accessibility | New design; axe-core 0 violations on 7 pages × 2 viewports; no sideways overflow on phones. | validation/axe-2026-12-05.json |
| Tests | **253 unit and integration tests, 22 Playwright tests**, all passing; CI green on each code commit. | `npx vitest run`, `npx playwright test` |

**Score:** unchanged at **75/100**. The new features raise capability but not the evidence the rubric asks for: still no social corpus with measured precision, recall and agreement, no independent reviewer, no independent users, no real-group Telegram test and no external audit. Those are the owner actions, and they are what would move the score.
