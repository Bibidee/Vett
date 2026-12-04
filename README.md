# Vett

Paste a Solana token promotion; get a per-claim verdict (Supported / Contradicted / Can't verify) with evidence, and a SHA-256 receipt anchored on Solana. Built for *Long Tail: a CoinGecko API Hackathon on Solana* (Analytics, Data & Media).

**Data by Coingecko API.** Point-in-time data, not investment advice.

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

## CoinGecko endpoints used (server-side, header `x-cg-pro-api-key`)
| Use | Path |
|---|---|
| Token info (dev, holders, distribution) | `/onchain/networks/solana/tokens/{addr}/info` |
| Main pool selection | `/onchain/networks/solana/tokens/{addr}/pools` |
| Locked liquidity, reserve | `/onchain/networks/solana/pools/{pool}` |
| Liquidity removals (PumpSwap, Meteora DAMM v2) | `/onchain/networks/solana/pools/{pool}/liquidity_events` |
Solana RPC: `getAccountInfo` (mint/freeze authority), Memo program for receipts.

## Rules v1.0.0
See `/method` (rendered from `lib/rules`). Boundaries are unit-tested in `tests/unit/rules.test.ts`.

## Limits
Beta holder data; locked liquidity updates daily; "Supported" ≠ safe; "Contradicted" ≠ fraud. Rate limits: 20/h per IP (web), 10/h per Telegram chat. See `VALIDATION.md` for what has and has not been tested, and `DECISIONS.md` for deviations from the spec.
