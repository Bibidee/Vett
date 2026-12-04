# AUDIT — Vett at baseline `a6d85b5` (4 Dec 2026)

Method: read every source file, ran baseline checks, wrote probe tests against the real rule and extractor code, and made live CoinGecko calls for the PumpSwap anomaly. "Confirmed" means reproduced, not inferred from documentation.

## Baseline checks (actual results)
| Check | Result |
|---|---|
| `npm ci` | ok |
| `tsc --noEmit` | 0 errors |
| `vitest run` | 7 files, 66 tests passed |
| `next build` | ok |
| `npm audit --omit=dev` | 6 moderate: `@solana/web3.js` v1 → jayson → uuid / stream-json; `standardwebhooks` → `@stablelib/ed25519` |
| Lint | none configured |
| Secret scan | gitleaks in CI only; local hook is a regex fallback; no secret files tracked (`git ls-files`) |
| Playwright E2E | none exist |
| Production DB | Neon Postgres (persistent; checks from 3–4 Dec still served) |

## Findings
Severity: **C** critical (wrong definitive verdict or integrity break), **H** high, **M** medium, **L** low. Status is updated as work lands (see FINAL_AUDIT.md).

| ID | Sev | Finding | Files | Repro (confirmed) |
|---|---|---|---|---|
| A-01 | C | R-LIQ ignores the claimed number and operator; fixed 95/50 thresholds. "30% locked" with 40% locked → **Contradicted** | lib/rules/liq.ts | probe: `{liquidity_locked >= 30}`, locked 40 → contradicted |
| A-02 | C | "LP burned" is treated as "locked ≥ 95%"; a lock percentage is not proof of burning | lib/rules/liq.ts, extract | probe: "LP burned", locked 100 → supported |
| A-03 | C | `locked_liquidity_percentage` is a share of the remaining LP. Drained pools read 100% locked. Live: pools H7YSSMLe…, 9FQtFpHU…, 2SMJZiay… had one `remove` of $129k–$206k on 3 Dec; reserve now ≈ $0.000001; locked now 100.0 (was ≈ 0 on 3 Dec) | lib/rules/liq.ts | live calls, 4 Dec |
| A-04 | C | Negation lost: "Mint authority not revoked" → claim "authority revoked (both)" | lib/extract/patterns.ts | probe |
| A-05 | C | Future/hypothetical asserted: "We will reach 10k holders" → holder claim ≥ 10,000 (could be Contradicted) | patterns.ts, LLM prompt | probe |
| A-06 | H | Questions asserted: "LP burned?" → claim | patterns.ts | probe |
| A-07 | H | Scope widened: "The team owns nothing" → single-developer-wallet claim | patterns.ts, rules/dev.ts | probe |
| A-08 | H | "Dev holds more than 2%" not extracted at all by patterns, and LLM schema can't express ">" vs "≥"; R-DEV only supports upper bounds | patterns.ts, rules/dev.ts | probe |
| A-09 | H | Freshness asymmetric: R-HOLD/R-TOP10 require < 24 h only for Contradicted; Supported accepts stale data; R-DEV and R-LIQ have no freshness policy | lib/rules/* | code |
| A-10 | H | Authority: any non-string field (missing, number, object) is read as `null` → "revoked". No account-owner / token-program check | lib/evidence/rpc.ts | code: `g(v)` returns null for undefined |
| A-11 | H | Removal evidence: single page (`per_page=50`) treated as complete; any removal since May 2026 contradicts a present-day claim; `next_cursor` ignored | lib/evidence/coingecko.ts, rules/liq.ts | code |
| A-12 | M | Numeric coercion: `Number(true)=1`, negative counts and >100% accepted | lib/evidence/coingecko.ts `num()` | code |
| A-13 | M | Pool identity not checked: the pool response's base token is never compared with the requested mint | lib/evidence/index.ts | code |
| A-14 | M | Token identification is a Base58 regex; no 32-byte decode; multiple addresses → first silently; explicit vs in-text conflict ignored | lib/input.ts, lib/telegram.ts | code |
| A-15 | H | Receipt verify accepts any tx whose memo matches: no `meta.err` check, no signer check, no network/finality check | components/VerifyButton.tsx | code |
| A-16 | H | `RULES_VERSION` comes from env, so changed rule code can carry an old version label | lib/env.ts | code |
| A-17 | H | Receipt sends are not atomic: concurrent views/polls can double-send; public GET triggers billable sends (`after(ensureReceipt)`), capped only by attempt count | app/api/checks/[id]/route.ts, lib/check.ts | code |
| A-18 | H | Privacy: Telegram group messages are published to the public feed and Ledger with no disclosure or opt-out; no unlisted checks | app/api/telegram/route.ts, app/page.tsx | code |
| A-19 | M | Telegram: no `update_id` dedupe; reply not threaded to the promotion | app/api/telegram/route.ts | code |
| A-20 | M | Rate-limit key trusts first `x-forwarded-for`; no global spend ceiling (spec: 503 BUDGET); no request-size limit | app/api/checks/route.ts, lib/ratelimit.ts | code |
| A-21 | M | DB: no FKs, no unique constraints beyond PKs; ad-hoc `CREATE IF NOT EXISTS`; no migration versioning | scripts/migrate.mjs | code |
| A-22 | M | Ledger counts founder tests, repeats and rechecks; no dedupe/cohorts/denominators everywhere; 2,000-card truncation undisclosed | lib/ledger.ts, app/ledger | code |
| A-23 | M | No promotion record separate from a check; no provenance label (founder test vs user vs collected) | schema | code |
| A-24 | L | `EvidenceSet.now`/`checkedAt` is taken after the first batch but before the pool/E6/OHLCV calls; per-slot `fetchedAt` is correct | lib/evidence/index.ts | code |
| A-25 | L | Home counters render 0 on the server and animate up; no lint; no E2E | components/CountUp.tsx | code |
| A-26 | L | 6 moderate npm advisories (transitive) | package-lock | npm audit |

## Not defects (checked)
- Optional OHLCV failure does not affect verdicts (`chart` slot is context only).
- 429/500 from CoinGecko yields only Can't verify (T-07 unit test).
- Verbatim-span rule is enforced for both extractors.
- No secrets in the repo or client bundle (server-only env access via `server-only`).
