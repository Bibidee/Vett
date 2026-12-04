# Vett

Paste a Solana token promotion and get a per-claim verdict (Supported / Contradicted / Can't verify) with evidence, and a SHA-256 receipt anchored on Solana. Built for *Long Tail: a CoinGecko API Hackathon on Solana* (Analytics, Data & Media).

**Data by Coingecko API.** Point-in-time data, not investment advice.

**Live:** https://vett-orcin.vercel.app · **Telegram:** [@VettCheckBot](https://t.me/VettCheckBot) · **Track:** Analytics, Data & Media

| Home (replays a real check) | Verdict card with snapshot and evidence charts | Shill Ledger | Receipt verified in the browser |
|---|---|---|---|
| ![Home](docs/screenshots/home.png) | ![Card](docs/screenshots/card.png) | ![Ledger](docs/screenshots/ledger.png) | ![Verify](docs/screenshots/verify.png) |

All screenshots show real checks of real tokens (4 Dec 2026, live data). The verify screenshot is production, devnet receipt.

## How it works
1. Fixed patterns turn the text into typed claims (free, no model). When `OPENAI_API_KEY` is set, OpenAI `gpt-5.4-mini` does this instead with one forced strict tool (`record_claims`) and no data; if it fails, patterns are used. The card records which extractor ran. Spans must appear verbatim or the claim is dropped.
2. Evidence comes from CoinGecko onchain and Solana RPC.
3. Fixed versioned rules decide each verdict. Missing/stale data → Can't verify, never Contradicted.
4. The card is canonicalised (RFC 8785), hashed (SHA-256) and written with the Memo program: `vett:v1:{checkId}:{hash}`. The card page's Verify button recomputes it in the browser.

## Setup
```
npm i
cp .env.example .env.local   # fill values; never commit
npm run hooks                # enables the pre-commit secret scan
npm run db:push              # create tables (needs DATABASE_URL)
npm run dev
npm test
```
Preview deployments should use `SOLANA_NETWORK=devnet`; production `mainnet-beta`.

## How Coingecko API is used
Coingecko onchain data is the evidence for four of the five rules. Without it Vett would only be an authority checker.
- **Token info** gives the developer address and holding %, holder count, top-10 share and holder update time (R-DEV, R-HOLD, R-TOP10).
- **Top pools by token** picks the main pool (highest reserve) and refuses tokens that are the quote side of their pool.
- **Pool by address** gives locked-liquidity % and reserve (R-LIQ).
- **Liquidity events** (Analyst tier, PumpSwap and Meteora DAMM v2) give remove events, so "LP burned" can only be Supported when no removals came back.
- **Pool OHLCV** (4h candles, 7 days) plus token name, logo, price, market cap, FDV, liquidity, 24h volume and holder distribution make the card's market snapshot and charts. This is context only; no rule reads it.
- **Shill Ledger** (`/ledger`, `/api/ledger`) aggregates every stored card: verdict share per claim type, claimed vs onchain holder counts, and why claims could not be verified.
- Every value on a card shows its API path and read time. Calls are server-side only, with the key in a header. "Data by Coingecko API" appears on every screen and bot message.
- Coverage was measured before building (`VALIDATION.md`, X1/X2/X1b).

## How Solana is used
- **Solana RPC `getAccountInfo`** (mainnet) is the authority for mint and freeze authority (R-AUTH).
- **Receipts:** each card is canonicalised (RFC 8785), hashed (SHA-256) and written with the **SPL Memo program** as `vett:v1:{checkId}:{hash}`. The Verify button recomputes the hash in the browser and reads the memo back over public RPC. Currently on devnet; mainnet is a single env switch (`SOLANA_NETWORK`).

### Endpoint list (server-side, header `x-cg-pro-api-key`)
| Use | Path |
|---|---|
| Token info (dev, holders, distribution) | `/onchain/networks/solana/tokens/{addr}/info` |
| Main pool selection | `/onchain/networks/solana/tokens/{addr}/pools` |
| Locked liquidity, reserve, price, market cap, volume | `/onchain/networks/solana/pools/{pool}` |
| 7-day price chart (context) | `/onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=4&limit=42` |
| Liquidity removals (PumpSwap, Meteora DAMM v2) | `/onchain/networks/solana/pools/{pool}/liquidity_events` |
Solana RPC: `getAccountInfo` (mint/freeze authority), Memo program for receipts.

## Rules v1.0.0
See `/method` (rendered from `lib/rules`). Boundaries are unit-tested in `tests/unit/rules.test.ts`.

## Limits
Beta holder data; locked liquidity updates daily; "Supported" ≠ safe; "Contradicted" ≠ fraud. Rate limits: 20/h per IP (web), 10/h per Telegram chat. See `VALIDATION.md` for what has and has not been tested, and `DECISIONS.md` for deviations from the spec.
