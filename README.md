# Vett — the promo says, the chain shows

Vett is a fact-checker for Solana token promotions. Paste a promo ("LP burned, dev holds 0%, 5k holders, renounced") or reply `/check` to it in Telegram. Vett splits the text into claims and checks each one against Coingecko onchain data and Solana. Fixed, versioned rules answer **Supported**, **Contradicted** or **Can't verify**, with the numbers, their sources and read times. The result is sealed on Solana so anyone can prove it was not edited later.

Scanners score tokens. Vett checks what people **say** about them, and keeps the record: Claim History for rechecks over time, and the Shill Ledger for aggregates.

**Live:** https://vett-orcin.vercel.app · **Telegram:** [@VettCheckBot](https://t.me/VettCheckBot) · **Track:** Analytics, Data & Media · On-chain data powered by [Coingecko API](https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral). Point-in-time data, not investment advice.

| Home (replays a real check) | Verdict card | Shill Ledger | Receipt verified in the browser |
|---|---|---|---|
| ![Home](docs/screenshots/home.png) | ![Card](docs/screenshots/card.png) | ![Ledger](docs/screenshots/ledger.png) | ![Verify](docs/screenshots/verify.png) |

Screenshots are real checks of real tokens (4 Dec 2026). Receipts are currently on Solana **devnet**; mainnet starts once the receipt wallet is funded (OWNER_ACTIONS.md #1).

## How a check works
1. **Read.** OpenAI `gpt-5.4-mini` with one strict forced tool, or the deterministic pattern extractor, turns the text into claims with exact spans and offsets. A deterministic guard re-reads every claim: questions, promises ("will reach 10k holders"), conditionals and reported claims are never judged; negation ("mint authority *not* revoked") is kept; "team" claims are not narrowed to one wallet; a number must literally appear in the words ("5k" can only be 5,000).
2. **Fetch.** Live evidence with path, HTTP status and read time: Coingecko token info, top pools, main pool (identity-checked), liquidity removals (paginated, completeness recorded) and price history (context only); Solana RPC for mint/freeze authority (mint owner and type validated).
3. **Rule.** Rules 2.0.0 compare each claim with the data on its own terms ("≥ 30% locked" vs 40% → Supported). Burning, permanent locks and lock duration are never claimed as verified. Empty pools, multi-pool tokens, recent removals, stale holder data and ambiguous wording → Can't verify. Rule versions are bound in code and pinned by golden tests.
4. **Seal.** The card (claims, verdicts, evidence manifest, expected signer and network) is canonicalised (RFC 8785), hashed (SHA-256) and written with the SPL Memo program as `vett:v2:{checkId}:{hash}`.

## Verify a receipt yourself
- Browser: open any card → **Verify receipt in my browser**. It recomputes the hash and checks, against public Solana RPC, the cluster, transaction success, Memo program, memo, signer registry and finality, step by step.
- CLI: `node scripts/verify-receipt.mjs <checkId>` (Node ≥ 22.18). Example (devnet, finalized): `node scripts/verify-receipt.mjs 01M914DSB8S5G6DQPJFM37J4KH`.
- A receipt proves the card was not changed after sealing. It does not prove the upstream data was correct.

## How Coingecko API is used
| Use | Endpoint | Feature |
|---|---|---|
| Developer wallet + holding, holder count, top-10 share and update time, name, logo | `/onchain/networks/solana/tokens/{addr}/info` | R-DEV, R-HOLD, R-TOP10, token snapshot |
| Main pool and liquidity scope across pools | `/onchain/networks/solana/tokens/{addr}/pools` | pool selection, quote-token refusal, multi-pool abstention |
| Locked liquidity %, reserve, price, market cap, volume, created time | `/onchain/networks/solana/pools/{pool}` | R-LIQ-LOCK, empty-pool guard, snapshot |
| Liquidity removals (Analyst; PumpSwap, Meteora DAMM v2) | `/onchain/networks/solana/pools/{pool}/liquidity_events?kind=remove` (cursor-paginated) | R-LIQ-REM, recent-removal guard |
| 7-day price (4 h closes) | `/onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=4&limit=42` | card chart (context only) |
| Coverage research | `new_pools`, `trending_pools`, `pools?sort=h24_volume_usd_desc` | X1/X1b, research frame |

All calls are server-side with the key in the `x-cg-pro-api-key` header: 4–8 per check, with a global daily budget. Attribution follows Coingecko's attribution guide on every data screen, Telegram message and export.

## How Solana is used
- **Evidence:** mainnet `getAccountInfo(jsonParsed, finalized)` is authoritative for mint and freeze authority; SPL Token and Token-2022 owners are validated, and Token-2022 extensions are surfaced as limitations.
- **Receipts:** SPL Memo transactions from a dedicated memo-only signer listed in `lib/signers.ts`. The atomic lease and stored signature mean no double sends. Verification checks cluster genesis, success, program id, memo, signer and finality.

## Product surfaces
`/` check a promo (token confirmation when ambiguous; public or unlisted) · `/c/{id}` verdict card (says vs shows, evidence, limitations, receipt, verify, share, recheck) · `/p/{promotionId}` Claim History (every immutable check plus what changed) · `/ledger` Shill Ledger (cohorts, dedupe, denominators, intervals, JSON/CSV) · `/method` rules and limits · @VettCheckBot (reply `/check` to a promotion).

## Setup
```
npm ci
cp .env.example .env.local        # placeholders only; never commit real values
npm run dev                       # no DATABASE_URL → in-memory Postgres (PGlite), migrated automatically
npm test                          # 158 unit + integration tests (PGlite Postgres)
npm run e2e                       # 12 Playwright tests (desktop + mobile)
npm run db:migrate                # apply migrations to DATABASE_URL (also runs before every Vercel build)
```
Environment: `CG_PRO_API_KEY`, `OPENAI_API_KEY` (optional; patterns otherwise), `LLM_MODEL`, `DATABASE_URL`, `SOLANA_NETWORK`, `SOLANA_RPC_URL` (receipts), `SOLANA_DATA_RPC_URL` (evidence, default mainnet), `RECEIPT_SECRET_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `ADMIN_SECRET`, `IP_HASH_SALT`, `PUBLIC_BASE_URL`, `DAILY_CHECK_BUDGET`, `DAILY_LLM_BUDGET`, `DAILY_RECEIPT_BUDGET`.

## Documentation
METHODOLOGY.md (rules, normalisation, research protocol) · RESEARCH.md (measured findings) · VALIDATION.md (test matrix with results) · AUDIT.md / FINAL_AUDIT.md (findings, fixes, traceability, score) · ARCHITECTURE.md · SECURITY.md · DECISIONS.md · OWNER_ACTIONS.md · DEMO.md · PROGRESS.md.

## Limits
Verdicts are only as good as Coingecko's indexed data. Holder data is beta, and locked liquidity is a daily main-pool figure. "Supported" is not "safe", and "Contradicted" is not proof of fraud. Claims about listings, teams or plans are not checkable onchain. The Shill Ledger is early data and labels where each check came from. Built during the hackathon from 1 Dec 2026.
