# FINAL_AUDIT — 4 Dec 2026

Baseline `a6d85b5` → this report. Production: https://vett-orcin.vercel.app (rules 2.0.0, receipts v2 on devnet). Every "Passed" below has a test or a reproducible live check; anything else is marked Partial or Blocked.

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

`git log --oneline a6d85b5..HEAD` lists every change.

## 3. Test commands and results (4 Dec 2026)
| Command | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx vitest run` | **158 passed** (17 files; Postgres via PGlite) |
| `npx playwright test --trace off` | **12 passed** (desktop + mobile) |
| `npm run build` | ok |
| `npm audit --omit=dev --audit-level=high` | pass (6 moderate transitive, 0 high/critical) |
| gitleaks 8.24.3, all 35 commits | no leaks |
| GitHub Actions on `7110f70` | gitleaks ✓, typecheck ✓, tests ✓, build ✓, audit ✓, e2e ✓ |

## 4. Live deployment verification
- Migrations 1 and 2 applied to production Neon (build log 4 Dec).
- Production check `01M914DSB8S5G6DQPJFM37J4KH`: v2 card, OpenAI extraction plus guard ("LP burned?" → NOT_ASSERTED), multi-pool abstention, receipt **finalized**.
- Drained pool (`DQp7BT…`): "LP locked" / "100% locked" → Can't verify (POOL_EMPTY_OR_UNKNOWN); "no LP removed" → Contradicted by a real $206k removal.
- Timing (4 checks): verdicts 2.0–4.6 s (median 2.9 s); receipt finalized 4.1–6.2 s.
- Telegram webhook: bad secret → 401.

## 5. Receipt verification links
- v2: `node scripts/verify-receipt.mjs 01M914DSB8S5G6DQPJFM37J4KH` → 12/12 PASS, FINALIZED · https://solscan.io/tx/44fJZFaW4xaaCKfX7Y6xSjwLQJcFrsPNeRqXhvyyFquCzgy3fqLHRtQBK3JQpwVxX4ynF2pX3qqS1RNMgZZXvUCW?cluster=devnet
- v1 (backward compatibility): `01M90QV41MJSZSJRRWD9W2XQ8V` → 11/11 PASS, FINALIZED · https://solscan.io/tx/5RtrCqZjHne4HzADhX3SNXi9yVnRUxhw9bc6s43gnzrUAxJ9DgNLCnNa7nNW3YrvWmGDiFDF5fuiUGvsq4r36Xa7?cluster=devnet
- **Mainnet: none yet** (blocked: wallet unfunded, OWNER_ACTIONS #1). No devnet receipt is described as mainnet anywhere.

## 6. Research dataset and results
Protocol pre-registered (`0c3ca32`). Sweep 1: 394 tokens sampled; 212 descriptions; **0 eligible** (Finding 1, 95% CI 0–1.8%); screen audited, not changed (amendment A1). Social corpus, extraction P/R and verdict agreement: **not measured** (blocked on OWNER_ACTIONS #2–3). Findings 2–3 (coverage; drained-pool locked %) measured.

## 7. API expenditure and performance
Coingecko: 4–8 calls per check (8 only with ≥ 150 removal events); research sweep 419 + audit 212 calls; X1/X1b 228. Daily budgets: 500 checks, 1,000 LLM calls, 300 receipts. Receipt cost 0.000005 SOL each; ≤ 6 broadcasts per check.

## 8. Security review
SECURITY.md. No secret in the repo, its history or the client bundles (T-14). Webhook auth, schema validation, dedupe, size caps, budgets, constant-time compares, XSS-safe rendering (E2E), privacy defaults (Telegram unlisted).

## 9. Remaining limitations
- No mainnet receipt; no social research corpus; no independent reviewer or users; no real-group Telegram test.
- Coingecko API terms unread (Cloudflare challenge); exports exclude raw values as a precaution.
- Card removal/redaction is a manual operator action (delete rows; the onchain hash stays). No self-service removal flow.
- Token confirmation is shown on ambiguity and on the card (name, logo, mint), not as a mandatory step for every check.
- No linter configured; no external security audit; 6 moderate transitive advisories (web3.js v1).
- Ledger aggregation loads up to 5,000 cards in memory (disclosed on the page); fine at hackathon scale.

## 10. Owner-action blockers
OWNER_ACTIONS.md #1–#8.

## 11. Score against the 100-point rubric (evidence only)
| Criterion | Max | Score | Why not full |
|---|---|---|---|
| Verification correctness | 25 | 19 | All P0 correctness work implemented and tested (adversarial, golden, schema drift, live drained-pool case), but no measured agreement on real promotions (X4/T-02) |
| Product differentiation | 15 | 10 | Claim-level checks, Claim History, provenance and Ledger shipped; no demonstrated independent usage yet |
| Coingecko integration | 15 | 13 | Central to every rule; documented endpoints, budgets, attribution per guide; licence terms unconfirmed |
| Original research and empirical validation | 15 | 5 | Pre-registered protocol, an honest null finding, coverage and drained-pool findings; no social corpus, no P/R, no agreement metrics |
| Security and reliability | 10 | 9 | Comprehensive controls and tests; no external audit; moderate advisories |
| Solana receipt integrity | 10 | 7 | v2 binding, strict 12-step verification, leased sending, real finalized receipts; mainnet blocked |
| UI, UX, accessibility | 5 | 4 | Responsive, keyboard, reduced motion, labelled charts, E2E on mobile; no axe/WCAG audit run |
| Documentation and presentation | 5 | 4 | Complete doc set; demo video not recorded |
| **Total** | **100** | **71** | A 100/100 needs the blocked items: mainnet receipt, the social corpus with measured agreement, and independent users |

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
| 6 | Receipt v2, strict verify, signer registry, states, script, v1 compat | card.ts, verify.ts, signers.ts, check.ts | verify.test, CLI on 2 real receipts | Partial: mainnet blocked |
| 7 | Leases, idempotency, no GET sends, Telegram dedupe, size caps, budgets, migrations | store-sql.ts, check.ts, routes, security.ts, migrations.ts | check.test concurrency, migrations.test, e2e 413 | Passed |
| 8 | Promotion records, provenance, privacy, unlisted, disclosure | migration 2, store, HomeForm, telegram route | check.test unlisted exclusion, e2e | Partial: no self-service removal flow; terms unconfirmed |
| 9 | Claim History, recheck, diff states | lib/history.ts, /p/[id], recheck API | history.test, e2e recheck | Passed (manual rechecks; no scheduled monitoring) |
| 10 | Ledger dedupe, cohorts, filters, denominators, CI, export | lib/ledger.ts, /ledger, /api/ledger | ledger.test | Passed |
| 11 | Original research (100–300 promotions, ≥ 50 annotated, agreement) | METHODOLOGY §B, scripts/research/frame.ts, RESEARCH.md | Finding 1 reproducible | Blocked (corpus) |
| 12 | Coingecko excellence, attribution | evidence/*, README table, attribution | — | Partial: terms page unread |
| 13 | UX: token confirm, loading ≠ zero, a11y, responsive | HomeForm, CountUp, CardView | e2e desktop + mobile | Partial: no axe audit |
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
