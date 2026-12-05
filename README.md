# Vett — shills make promises, the chain keeps receipts

Vett is a fact-checker for Solana tokens and their promotions. It tests what people **say** about a token against onchain data, claim by claim, and seals the result on Solana so nobody can quietly edit it.

- **Paste a promotion** (web, or `/check` in Telegram): each factual claim ("LP locked", "dev holds 0%", "market cap $1M", "graduated") gets **Supported**, **Contradicted** or **Can't verify**, with the numbers, their sources and read times.
- **Connect a wallet** (read-only) and Vett opens a **case file** on every token you hold: the seven promises most promotions make, tested against live data.
- **Verify it yourself**: every card's hash is written to Solana; your browser or a script can recompute and check it.

A language model only extracts the claims. It never decides what is true. Fixed, versioned rules compare each claim with Coingecko onchain data and Solana, and missing data can only ever give "Can't verify".

**Live:** https://the-vett.vercel.app · **Telegram:** [@VettCheckBot](https://t.me/VettCheckBot) · **Source:** https://github.com/Bibidee/Vett · **Track:** Analytics, Data & Media, *Long Tail: a CoinGecko API Hackathon on Solana*
On-chain data powered by [Coingecko API](https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral). Point-in-time data, not investment advice.

| Home | Verdict card | Token case file |
|---|---|---|
| ![Home](docs/screenshots/home.png) | ![Card](docs/screenshots/card.png) | ![Case file](docs/screenshots/casefile.png) |

| "Break it": tamper with a sealed card | Shill Ledger | Card on a phone |
|---|---|---|
| ![Verify](docs/screenshots/verify.png) | ![Ledger](docs/screenshots/ledger.png) | ![Mobile](docs/screenshots/card-mobile.png) |

Screenshots are real checks of a real token (5 Dec 2026). The promotion text on that card was written by the builder and is labelled DEMO on the card; the token, the pool, the $206k liquidity removal and the verdicts are real (RESEARCH.md, Finding 3).

## What Vett can check
Liquidity locked / burned / not removed · mint and freeze authority · developer and top-10 holding · holder count · **market cap / FDV · token age · launchpad graduation** (any launchpad Coingecko indexes).

Hype, news, partnerships, listings and "who said what on X" have no onchain evidence and get **no verdict**. The platform a promotion came from does not matter: the check is against the token's data. You can paste an address or a **link** (Pump.fun, Axiom, Dexscreener, GMGN and similar links work whenever they contain the token or pool address); only the address is read, the site is never opened, and a pool address is resolved to its token.

## How a check works
1. **Read.** OpenAI `gpt-5.4-mini` with one strict forced tool, or the deterministic pattern extractor, turns the text into claims with exact spans. A deterministic guard re-reads every claim: questions, promises ("will reach 10k holders"), conditionals and reported claims are never judged; negation is kept; a bare "1 million" is not a market-cap claim; "the other variant of X…" is about another token and is not decided.
2. **Fetch.** Live evidence with request path, HTTP status and read time: Coingecko token info, token-level market data, pools, pool detail, liquidity removals and 7-day prices; Solana RPC for mint and freeze authority.
3. **Rule.** Rules 2.2.0 (`lib/rules`, versions bound in code and pinned by golden tests) compare each claim with the data on its own terms. A claim that fails now but could have been true earlier in the 7-day range (market cap) is Can't verify, not Contradicted. Empty pools, multi-pool tokens, recent removals, stale holder data and ambiguous wording → Can't verify. No score, no "safe" badge.
4. **Seal.** The card (claims, verdicts, evidence manifest, expected signer and network) is canonicalised (RFC 8785), hashed (SHA-256) and written with the SPL Memo program as `vett:v2:{checkId}:{hash}`.

Every rule, threshold and limit is on the website's `/method` page and in METHODOLOGY.md.

## Wallet case files
- **Connect** via the Wallet Standard: every installed Solana wallet (Phantom, Solflare, Backpack, …) is listed; phones get "open in wallet app" links; anyone can paste an address. Vett only reads the public address: no signature, no transaction, nothing stored.
- **Holdings:** `getTokenAccountsByOwner` (SPL Token and Token-2022), priced with Coingecko's multi-token endpoint (≤ 50 per call). A partial RPC answer is never shown as a complete wallet.
- **Case file per token** (`/t/{mint}`): liquidity locked, no liquidity pulled, mint and freeze renounced, dev under 5%, top 10 under 30%, 1,000+ holders, through the same rules as a promotion check. They are labelled as common promises, not claims anyone made about the token; unsealed, never counted in the Ledger, no score. `/check <address>` in Telegram returns the same case file.

## Verify a receipt yourself
- **Browser:** open a card → **Verify receipt in my browser**, or try to cheat on the home page (**Break it**: flip a verdict, inflate a number, borrow another receipt, claim the wrong network) and see which check catches it. Hashing and every check run in your browser; public mainnet RPC refuses browsers, so mainnet reads go through a read-only relay (`/api/rpc/mainnet-beta`: three read methods, forwarded unchanged).
- **CLI** (Node ≥ 22.18, reads Solana directly): `node scripts/verify-receipt.mjs 01M92DTT2EBVP62N596RZW485N` → 12/12 PASS, FINALIZED on mainnet.
- A receipt proves the card was not changed after sealing. It does not prove the upstream data was correct. Receipts are on **mainnet** from 5 Dec 2026; earlier cards keep their devnet receipts, each labelled with its network.

## Telegram bot (@VettCheckBot)
Webhook only (`POST /api/telegram`, secret-token header, each `update_id` processed once).
- `/start`: welcome and inline menu: **Check a Token Promotion**, **How Vett Works**, **Visit Vett Website**.
- `/check`: reply to a promotion, or `/check <promotion text>` (the address or a link can be in the text). `/check <address or link>` on its own returns the token's case file.
- Button presses edit the menu in place; stale or invalid buttons get a short notice; in private chats stray messages get a one-line guide; groups are never answered unless the message is `/start` or `/check`. Telegram checks are unlisted (never in the public feed or Ledger).
- Operator endpoint `GET/POST /api/telegram/setup` (admin header): webhook status, command list, `allowed_updates` (the webhook must deliver `callback_query`), webhook URL. Code: `lib/tgbot.ts`, `lib/telegram.ts`, `app/api/telegram/`.

## How Coingecko API is used
| Use | Endpoint | Feature |
|---|---|---|
| Developer wallet and holding, holder count, top-10 share, update time, name, logo | `/onchain/networks/solana/tokens/{addr}/info` | R-DEV, R-HOLD, R-TOP10, snapshot |
| Pools of a token: main pool, scope, earliest pool time, launch venue | `/onchain/networks/solana/tokens/{addr}/pools` | pool choice, multi-pool abstention, R-AGE, venue label |
| Locked liquidity %, reserve, price, volume, created time | `/onchain/networks/solana/pools/{pool}` | R-LIQ-LOCK, empty-pool guard |
| Liquidity removals (PumpSwap, Meteora DAMM v2) | `/onchain/networks/solana/pools/{pool}/liquidity_events?kind=remove` | R-LIQ-REM, recent-removal guard |
| 7-day price (4 h candles), high and low | `/onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=4&limit=42` | card chart, R-MCAP range |
| Token-level price, market cap, FDV, launchpad graduation | `/onchain/networks/solana/tokens/multi/{address}` | R-MCAP, R-GRAD |
| Wallet holdings pricing (≤ 50 per call) | `/onchain/networks/solana/tokens/multi/{addresses}` | wallet case files |
| Coverage research | `new_pools`, `trending_pools`, `pools?sort=h24_volume_usd_desc` | research frame |

All calls are server-side with the key in the `x-cg-pro-api-key` header; about 6–9 per check, under global daily budgets. Attribution ("On-chain data powered by Coingecko API") is on every data screen, Telegram message and export.

## How Solana is used
- **Evidence:** mainnet `getAccountInfo(jsonParsed, finalized)` is authoritative for mint and freeze authority; SPL Token and Token-2022 owners are validated and Token-2022 extensions are surfaced.
- **Receipts:** SPL Memo transactions from a dedicated memo-only signer listed in `lib/signers.ts`; an atomic lease and a stored signature prevent double sends. Verification checks cluster genesis, transaction success, program id, memo, signer registry, the signer bound into the card, and finality.

## Pages
`/` wallet connect, check a promo, tamper lab · `/w/{address}` wallet case files · `/t/{mint}` token case file · `/c/{id}` verdict card · `/p/{promotionId}` Claim History (every immutable check and what changed) · `/ledger` Shill Ledger (cohorts, dedupe, denominators, intervals, JSON/CSV) · `/method` rules and limits.

## Setup
```
npm ci
cp .env.example .env.local        # placeholders only; never commit real values
npm run dev                       # no DATABASE_URL → in-memory Postgres (PGlite), migrated automatically
npm test                          # 253 unit and integration tests
npm run e2e                       # 22 Playwright tests (desktop and mobile)
npm run db:migrate                # apply migrations to DATABASE_URL (also runs before every Vercel build)
```
Environment variables are listed in `.env.example`. Secrets are server-only and never in the repo, logs or client bundles.

## Documentation
| File | What it is |
|---|---|
| PROGRESS.md | what is done, what is left |
| OWNER_ACTIONS.md | things only the owner can do |
| METHODOLOGY.md | rules, normalisation, research protocol (pre-registered) with dated amendments |
| RESEARCH.md | measured findings, with denominators |
| VALIDATION.md | test matrix with real results |
| FINAL_AUDIT.md, AUDIT.md | findings, fixes, traceability, evidence-only score |
| ARCHITECTURE.md, SECURITY.md, DECISIONS.md | design, threat model, why things are the way they are |
| DEMO.md | the 3-minute demo script |

## Limits
Verdicts are only as good as Coingecko's indexed data. Holder data is beta; locked liquidity is a daily figure. "Supported" is not "safe" and "Contradicted" is not proof of fraud. Vett describes data, never people. Off-chain claims are not checkable. The Shill Ledger is early data and labels where each check came from. No external security audit has been done. Built during the hackathon, from 1 Dec 2026.
