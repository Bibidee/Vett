# Vett — shills make promises, the chain keeps receipts

Vett is a fact-checker for Solana tokens and their promotions. **Connect a wallet** (Phantom, Solflare, Backpack or any Wallet Standard wallet; read-only, nothing is signed) and Vett opens a **case file** on every token you hold, testing the promises almost every promotion makes against live data. Or paste a promo. Paste a promo ("LP burned, dev holds 0%, 5k holders, renounced") or reply `/check` to it in Telegram. Vett splits the text into claims and checks each one against Coingecko onchain data and Solana. Fixed, versioned rules answer **Supported**, **Contradicted** or **Can't verify**, with the numbers, their sources and read times. The result is sealed on Solana so anyone can prove it was not edited later.

Scanners score tokens. Vett checks what people **say** about them, and keeps the record: Claim History for rechecks over time, and the Shill Ledger for aggregates.

**Live:** https://the-vett.vercel.app · **Telegram:** [@VettCheckBot](https://t.me/VettCheckBot) · **Track:** Analytics, Data & Media · On-chain data powered by [Coingecko API](https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral). Point-in-time data, not investment advice.

> Screenshots below show the previous design (4 Dec 2026); the live site has the wallet case files and the new design.

| Home (replays a real check) | Verdict card | Shill Ledger | Receipt verified in the browser |
|---|---|---|---|
| ![Home](docs/screenshots/home.png) | ![Card](docs/screenshots/card.png) | ![Ledger](docs/screenshots/ledger.png) | ![Verify](docs/screenshots/verify.png) |

Screenshots are real checks of real tokens (4 Dec 2026). Receipts are written to Solana **mainnet** from 5 Dec 2026 (the receipt wallet was funded); earlier cards keep their devnet receipts, each labelled with its network.

## How a check works
1. **Read.** OpenAI `gpt-5.4-mini` with one strict forced tool, or the deterministic pattern extractor, turns the text into claims with exact spans and offsets. A deterministic guard re-reads every claim: questions, promises ("will reach 10k holders"), conditionals and reported claims are never judged; negation ("mint authority *not* revoked") is kept; "team" claims are not narrowed to one wallet; a number must literally appear in the words ("5k" can only be 5,000).
2. **Fetch.** Live evidence with path, HTTP status and read time: Coingecko token info, top pools, main pool (identity-checked), liquidity removals (paginated, completeness recorded) and price history (context only); Solana RPC for mint/freeze authority (mint owner and type validated).
3. **Rule.** Rules 2.0.0 compare each claim with the data on its own terms ("≥ 30% locked" vs 40% → Supported). Burning, permanent locks and lock duration are never claimed as verified. Empty pools, multi-pool tokens, recent removals, stale holder data and ambiguous wording → Can't verify. Rule versions are bound in code and pinned by golden tests.
4. **Seal.** The card (claims, verdicts, evidence manifest, expected signer and network) is canonicalised (RFC 8785), hashed (SHA-256) and written with the SPL Memo program as `vett:v2:{checkId}:{hash}`.

## What Vett can check
Liquidity locked / burned / not removed, mint and freeze authority, developer and top-10 holding, holder count, **market cap / FDV, token age, launchpad graduation** (rules 2.2.0; any launchpad Coingecko indexes). Anything about off-chain facts (team, partnerships, listings, news, who said what on X) has no onchain evidence and gets no verdict. The platform a promo came from does not matter: the check is against the token's onchain data. **Paste a link instead of an address:** Pump.fun, Axiom, Dexscreener, GMGN, Birdeye, Solscan, Fomo or any link that contains a token or pool address works; only the address is read (the site is never opened), a pool address is resolved to its token with Coingecko, and several addresses for the same token count as one. Each card says where the token launched, where it trades now and whether it graduated.

## Wallet case files
- **Connect:** Wallet Standard discovery lists every installed Solana wallet (Phantom, Solflare, Backpack, …). Phones get "open in Phantom / Solflare / Backpack" links; anyone can paste an address. Vett only reads the public address: no signature, no transaction, nothing stored.
- **Holdings:** `getTokenAccountsByOwner` (SPL Token and Token-2022) on mainnet RPC, priced with Coingecko's `/onchain/networks/solana/tokens/multi/{addresses}` (≤ 50 per call). A partial RPC answer is never shown as a complete wallet.
- **Case file per token (`/t/{mint}`):** seven common promotion claims (liquidity locked, no liquidity pulled, mint and freeze renounced, dev under 5%, top 10 under 30%, 1,000+ holders) run through the same versioned rules as a promo check. They are labelled as common claims, not claims anyone made about the token; unsealed; never counted in the Ledger; no score.

## Verify a receipt yourself
- Browser: open any card → **Verify receipt in my browser**, or try to cheat on the home page (**Break it**: flip a verdict, inflate a number, borrow another receipt, claim the wrong network) and see which check catches it. Hashing and every check run in the browser. Devnet is read directly; public mainnet RPC refuses browsers, so mainnet reads go through a read-only relay (`/api/rpc/mainnet-beta`, three read methods, forwarded unchanged).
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
| Token-level price, market cap, FDV and launchpad graduation | `/onchain/networks/solana/tokens/multi/{address}` | R-MCAP, R-GRAD |
| Earliest pool creation time (token age) | `/onchain/networks/solana/tokens/{addr}/pools` | R-AGE |
| Wallet holdings pricing (≤ 50 per call) | `/onchain/networks/solana/tokens/multi/{addresses}` | wallet case files |
| Coverage research | `new_pools`, `trending_pools`, `pools?sort=h24_volume_usd_desc` | X1/X1b, research frame |

All calls are server-side with the key in the `x-cg-pro-api-key` header: 4–8 per check, with a global daily budget. Attribution follows Coingecko's attribution guide on every data screen, Telegram message and export.

## How Solana is used
- **Evidence:** mainnet `getAccountInfo(jsonParsed, finalized)` is authoritative for mint and freeze authority; SPL Token and Token-2022 owners are validated, and Token-2022 extensions are surfaced as limitations.
- **Receipts:** SPL Memo transactions from a dedicated memo-only signer listed in `lib/signers.ts`. The atomic lease and stored signature mean no double sends. Verification checks cluster genesis, success, program id, memo, signer and finality.

## Telegram bot (@VettCheckBot)
Webhook only (`POST /api/telegram`, secret-token header, one processing per `update_id`). Commands: `/start` (welcome and inline menu: **Check a Token Promotion**, **How Vett Works**, **Visit Vett Website**) and `/check` (reply to a promotion, or `/check <promotion text>`; the address or a Pump.fun / Axiom / Dexscreener / GMGN link can be in the text; `/check <address or link>` on its own returns the token's case file). Button presses edit the menu message in place; stale or invalid buttons get a short notice; in private chats stray messages get a one-line guide, in groups ordinary chat is never answered. Operator endpoint `GET/POST /api/telegram/setup` (admin header) shows the webhook status and sets the command list and `allowed_updates` (the webhook must deliver `callback_query`). Code: `lib/tgbot.ts` (menu and callbacks), `lib/telegram.ts` (card text, `/check` parsing), `app/api/telegram/`.

## Product surfaces
`/` wallet connect + check a promo + tamper lab · `/w/{address}` wallet case files · `/t/{mint}` token case file · `/c/{id}` verdict card (says vs shows, evidence, limitations, receipt, verify, share, recheck) · `/p/{promotionId}` Claim History (every immutable check plus what changed) · `/ledger` Shill Ledger (cohorts, dedupe, denominators, intervals, JSON/CSV) · `/method` rules and limits · @VettCheckBot (reply `/check` to a promotion).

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
