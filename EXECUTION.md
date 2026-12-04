# EXECUTION — ordered plan and acceptance criteria

Order follows the directive's phases. Each item links to AUDIT findings (A-xx). An item is done only when its acceptance test exists and passes; status is tracked in FINAL_AUDIT.md.

## Phase 1 — Verification correctness (rules v2.0.0)
| # | Work | Fixes | Acceptance |
|---|---|---|---|
| 1.1 | Claim model v2: offsets, operator (`> ≥ < ≤ = ~`), negation, modality (asserted/question/future/hypothetical/quoted), subject (dev wallet/team/insiders), token reference, ambiguity | A-04..A-08 | Adversarial suite: each directive example yields the correct modality/negation/operator/subject; non-asserted claims → Can't verify `NOT_ASSERTED` |
| 1.2 | Deterministic guard on LLM output: numbers re-parsed from the span, modality/negation re-detected; disagreement → `AMBIGUOUS` | A-04..A-08 | "5k" never becomes 50,000; LLM claims contradicting the guard are abstained |
| 1.3 | Split liquidity types: `liquidity_locked` (claim-specific %), `liquidity_burned`, `liquidity_permanent`, `liquidity_lock_duration`, `liquidity_no_removal` | A-01..A-03 | "30% locked" vs 40% → Supported; "100% locked" vs 40% → Contradicted; burned/permanent/duration → Can't verify with reason; empty pool (reserve < $1,000) → Can't verify; removal in last 48 h → Can't verify |
| 1.4 | Removals: follow `next_cursor` up to a page cap; record completeness; `liquidity_no_removal` decided only with complete coverage of the pool lifetime | A-11 | Incomplete pagination → Can't verify `EVIDENCE_INCOMPLETE` |
| 1.5 | Symmetric freshness: holder data ≤ 24 h for both Supported and Contradicted; future timestamps rejected; fields without upstream time are labelled "as reported at read time" | A-09 | Boundary tests at 24 h for both verdicts; future timestamp → Can't verify |
| 1.6 | Ownership scope: dev-wallet claims only; team/insider claims → Can't verify `SCOPE_BROADER_THAN_EVIDENCE`; both directions of operator | A-07, A-08 | "team owns nothing" → Can't verify; "dev holds more than 2%" with 31% → Supported |
| 1.7 | Authority v2: owner = SPL Token or Token-2022, parsed type `mint`, field present; explicit null vs valid pubkey vs malformed; mint and freeze separate; negated claims; Token-2022 extensions surfaced as limitations | A-10 | Missing field / malformed → Can't verify; wrong owner → Can't verify; "not revoked" with authority set → Supported |
| 1.8 | Strict parsers: reject booleans, negatives, > 100%, NaN, bad timestamps; keep valid 0; pool base token must equal the mint | A-12, A-13 | Schema-drift fixtures → only Can't verify |
| 1.9 | Token identification: 32-byte decode; multiple/conflicting addresses → `AMBIGUOUS_TOKEN` with candidates; non-mint accounts → `NOT_A_MINT` | A-14 | Unit tests per case; API returns candidates |
| 1.10 | Rule registry: versions are code constants; env cannot relabel; golden-behaviour test per version | A-16 | Changing a rule without bumping its version fails CI |

## Phase 2 — Provenance, privacy, receipts, reliability
| # | Work | Fixes | Acceptance |
|---|---|---|---|
| 2.1 | Versioned SQL migrations with FKs/uniques; tested on an in-process Postgres (PGlite) | A-21 | Migration test passes from empty and from the v1 schema |
| 2.2 | Promotion records (fingerprint, source kind, URL, platform, publish time, visibility) separate from checks; existing rows → `legacy_unclassified` | A-23 | Every check links to a promotion; founder tests and collected items labelled |
| 2.3 | Visibility: public / unlisted; Telegram checks unlisted by default; disclosure before submit | A-18 | Unlisted never appears in feed, Ledger or exports (test) |
| 2.4 | Receipt v2: manifest (evidence values, provenance, rule versions, signer, network); memo `vett:v2:{id}:{hash}`; signer registry | A-15 | Card v1 still verifies; v2 verifies |
| 2.5 | Strict verification (browser + `scripts/verify-receipt.mjs`): tx success, Memo program id, signer ∈ registry for the network, finality | A-15 | Tampered card, wrong signer, failed tx, wrong network → Mismatch/Unavailable (tests) |
| 2.6 | Atomic receipt lease; signature persisted before send and reconciled before resend; no sends from GET; user retry via POST with limits | A-17 | Concurrency test: N parallel ensureReceipt → one send |
| 2.7 | Telegram: `update_id` dedupe, reply threaded to the promotion, payload validation | A-19 | Duplicate update → one check |
| 2.8 | Trusted client IP, request-size cap, global daily budgets (checks, LLM, receipts) → 503 `BUDGET` | A-20 | Tests for each |

## Phase 3 — Research corpus and validation
| # | Work | Acceptance |
|---|---|---|
| 3.1 | METHODOLOGY.md written before collection (source, eligibility, dedupe, annotation, exclusions) | committed before the first collected item |
| 3.2 | Collect public token self-descriptions from Coingecko token info (`description`) across new/trending/top pools, without selecting by outcome; source + collection time recorded | ≥ 100 eligible items, or the actual number reported |
| 3.3 | Annotated set (claims, operators, modality); held-out split; extraction P/R for LLM and patterns separately; verdict agreement vs manual evidence reading | metrics reported as measured, with failures |
| 3.4 | Owner-collected Telegram/X promotions and an independent reviewer subset | OWNER_ACTIONS.md |

## Phase 4 — Claim History and Ledger
| # | Work | Acceptance |
|---|---|---|
| 4.1 | Recheck creates a new immutable check under the same promotion; `/p/{id}` history and per-claim diff with the directive's change states | E2E: recheck shows both snapshots and diff |
| 4.2 | Ledger v2: cohorts (research / user / founder / all), first-check only, fingerprint dedupe, distinct tokens, filters, denominators beside every %, Wilson intervals, truncation disclosure, CSV/JSON export | unit tests on dedupe and cohort separation |

## Phase 5–6 — Telegram, UX, tests, docs, submission
- Token confirmation step on the web form; loading ≠ zero; accurate share images.
- Playwright E2E (submit, card, XSS, verify UI), lint, CI (typecheck, unit, build, gitleaks, audit).
- Docs: ARCHITECTURE, METHODOLOGY, SECURITY, RESEARCH, OWNER_ACTIONS, FINAL_AUDIT with a traceability matrix and an evidenced rubric score.
