# ARCHITECTURE

```
 Browser / Telegram ──► Next.js on Vercel (all secrets server-side)
                          │
   POST /api/checks ──────┤  input.ts: decode 32-byte mint, ambiguity → candidates
   POST /api/telegram ────┤  secret header, schema, update_id dedupe, unlisted
                          ▼
              store.createCheck  ── promotions (fingerprint, provenance, visibility)
                          │            checks (initial | recheck, previous_check_id)
                          ▼
                     lib/check.ts runCheck ─┬─► extract (OpenAI strict tool → guard │ patterns)
                                            └─► collectEvidence ─► Coingecko E1 info, E2 pools,
                                                                    E3 pool (identity), E6 removals
                                                                    (paginated), OHLCV (context)
                                                                 ─► Solana RPC getAccountInfo (S1)
                          ▼
                 lib/rules (v2.0.0, pure, registry-bound) ─► verdict + reason + limitations
                          ▼
           card v2 (claims + context + manifest + seal) ─► JCS ─► SHA-256
                          ▼  saveRuled (atomic; sealed cards are never overwritten)
                 ensureReceipt: lease → sign → store signature → send → confirm/reconcile
                          ▼
              SPL Memo  vett:v2:{checkId}:{sha256}  (devnet now; mainnet after funding)

 Read side: /c/{id} card · /p/{promotionId} Claim History · /ledger + /api/ledger (cohorts, CSV)
 Verify:    lib/verify.ts (browser button and scripts/verify-receipt.mjs share it)
```

## Modules
| Path | Responsibility |
|---|---|
| `lib/extract/` | `openai.ts` / `index.ts` (LLM, one forced tool), `patterns.ts` (deterministic), `analyze.ts` (modality, negation, operator, subject, numbers), `guard.ts` (re-checks LLM output), `normalize.ts` (explicit proposition), `validate.ts` (schema, verbatim offsets) |
| `lib/evidence/` | `coingecko.ts` (strict parsers, endpoints), `index.ts` (collection, pool scope, pagination), `rpc.ts` (mint owner/type, authority states) |
| `lib/rules/` | `registry.ts` (versions), one file per rule family, `util.ts` (compare, tolerances, freshness, precheck) |
| `lib/card.ts`, `lib/verify.ts`, `lib/signers.ts`, `lib/receipt.ts` | card v1/v2, hashing, memo, verification, signer registry, sender |
| `lib/check.ts` | orchestration, evidence rows, context, receipt state machine |
| `lib/db/` | `migrations.ts` (versioned, runner), `sql.ts` (Neon / PGlite adapters), `store-sql.ts` (all queries) |
| `lib/ledger.ts`, `lib/history.ts` | Ledger cohorts/dedupe/Wilson; Claim History diff |
| `lib/security.ts`, `lib/ratelimit.ts` | client IP, body cap, constant-time compare, admin header, budgets, limits |

## Data model (migration 2)
`promotions(id, fingerprint UNIQUE, norm_fingerprint, text, token_address, source_kind, source_url, platform, external_id, published_at, collected_at, visibility)` → `checks(id, promotion_id FK, kind, previous_check_id, status, rules_version, card jsonb, card_hash, …)` → `claims`, `verdicts`, `evidence` (FKs) and `receipts(check_id FK, status, signature UNIQUE, attempts, lease_until, signer, memo_version, submitted_at, confirmed_at, finalized_at, last_error)`; `telegram_updates(update_id PK)`; `rate_limits(bucket PK)`; `schema_migrations`.

## Receipt state machine
`(none) → sending (lease) → submitted (signature stored) → confirmed → finalized`; on error `→ pending` (backoff) or `→ failed` after 6 broadcasts. A stored signature is checked on chain before any resend. Page views and polling never send.

## Budgets (measured 4 Dec 2026)
Coingecko calls per check: 4 typical (info, pools, pool, OHLCV) plus 1–4 liquidity-event pages on PumpSwap / Meteora DAMM v2 pools, so 4–8 (8 only with ≥ 150 removal events). Production timing over 4 checks: verdicts in 2.0–4.6 s (median 2.9 s), receipt finalized on devnet in 4.1–6.2 s.

## Deployment
Vercel project `vett` (production branch `main`, previews from branches; previews behind Vercel login). The build runs `scripts/migrate.mjs` (idempotent, additive migrations) before `next build`. Neon Postgres via the Vercel integration. Telegram webhook → `/api/telegram` with `secret_token` (messages and inline-button callbacks; `/check` runs the check pipeline, `/start` and buttons are the menu in `lib/tgbot.ts`). `/api/telegram/setup` is operator-only (webhook status, command list, `allowed_updates`).
