# SECURITY

## Secrets
| Secret | Where it lives | Never in |
|---|---|---|
| `CG_PRO_API_KEY`, `OPENAI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `IP_HASH_SALT`, `ADMIN_SECRET` | Vercel env (sensitive), server-only (`import "server-only"`) | repo, logs, URLs, client bundles |
| `RECEIPT_SECRET_KEY` (memo-only throwaway wallet) | Vercel env (encrypted, owner-revealable) | anywhere else; never logged |

Checks run on 4 Dec 2026: gitleaks 8.24.3 over all 35 commits, all branches → no leaks. All 12 production client JS chunks (632 KB) were searched for distinctive fragments of all 7 secrets, the Coingecko header name and API host → 0 hits (T-14). CI runs gitleaks on every push. The gitleaks allowlist covers only 32–44 char Base58 strings (Solana public keys); secret keys (87–88 chars), API keys (`-`, `:`) and the 64-hex admin secret still fail.

## Threats and controls
| Threat | Control | Test |
|---|---|---|
| Prompt injection in promotion text | Model has one forced tool, no data, no other tools; verbatim spans; deterministic guard re-reads modality, negation, operator and value; verdicts only from code rules | patterns.test, openai.test (guard), adversarial suite |
| Wrong definitive verdict | Rules 2.0.0 (claim-specific, scoped, freshness-gated both ways); abstain on ambiguity, other tokens, drained pools, multi-pool scope, incomplete pagination | rules.test, golden.test, evidence.test |
| Malformed upstream data | Strict parsers (no boolean/NaN/negative/out-of-range/future values); pool identity check; mint owner/type check | evidence.test |
| Receipt forgery / substitution | v2 card binds signer + network; verifier checks genesis hash, tx success, Memo program id, memo format and id, hash, signer registry, commitment | verify.test (12 failure modes); CLI on real receipts |
| Duplicate / runaway transactions | Atomic DB lease; signature stored before broadcast and reconciled before resend; ≤ 6 broadcasts per check with exponential backoff; GET never sends; retry endpoint rate-limited and budgeted | check.test (10-way concurrency → 1 send) |
| Forged Telegram updates | `secret_token` header compared in constant time; payload schema; `update_id` dedupe | input.test, check.test, production 401 smoke test |
| Flooding / cost | 20/h per hashed IP (web), 10/h per chat (Telegram), 10/h receipt retries per IP; global daily budgets (checks 500, LLM 1,000, receipts 300) → 503 `BUDGET`; 16 KB JSON body cap → 413 | check.test (atomic counter), e2e (413) |
| Client IP spoofing | Vercel overwrites forwarding headers; `x-vercel-forwarded-for` preferred | Vercel docs (request headers) |
| XSS | React escaping only; highlight by index slicing; no `dangerouslySetInnerHTML`; images only from `https:` URLs | e2e T-08 (payload stays text, no script runs) |
| Privacy | No accounts; salted daily IP hash only; Telegram checks unlisted by default; unlisted never in feed/Ledger/exports; only a hash goes on chain; publication disclosure on the form | check.test (unlisted exclusion), e2e |
| Admin misuse | `x-vett-admin` header (constant-time compare) only sets provenance labels; it can't change verdicts or cards | code review |

## Known limitations
- 6 moderate transitive advisories via `@solana/web3.js` v1 (jayson → uuid, stream-json) and `standardwebhooks`; no high or critical. Fixing needs web3.js v3 (breaking); risk is limited because RPC endpoints are trusted public Solana RPCs.
- No external security audit.
- Removal of a public card is an offchain operation (owner deletes the row); the onchain memo holds only a hash and stays.

## Reporting
Open a GitHub issue without exploit details, or contact the repository owner directly.
