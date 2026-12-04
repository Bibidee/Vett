# Decisions

Format: date · decision · reason.

- 2026-12-03 · Created a dedicated cloud environment with an allowlist (docs/pro-api CoinGecko, Anthropic, Telegram, Solana RPC hosts). · docs.coingecko.com was blocked; rule 4 requires checking live docs.
- 2026-12-03 · gitleaks binary can't be downloaded in this sandbox (github releases blocked). Pre-commit hook falls back to a regex scan when `gitleaks` is absent; CI runs gitleaks-action on every push. · Keeps the secret guard before any key is added.
- 2026-12-03 · Doc check vs spec (CoinGecko, verified 3 Dec 2026 from docs.coingecko.com):
  - E1 token info: `mint_authority` / `freeze_authority` are strings (`'no'` in the example), not null/address as the spec assumes. They are secondary anyway; Solana RPC `getAccountInfo` stays the authority for R-AUTH.
  - `holders.last_updated` is ISO string; `developer_holding_percentage` and `distribution_percentage.*` are **strings** → parse to numbers, treat NaN as missing.
  - E3 pool: `locked_liquidity_percentage` can be `null` (→ Can't verify).
  - E6 liquidity events: `kind` = add|remove, `volume_in_usd`, `block_timestamp`; cursor pagination via `meta.next_cursor`; history from May 2026; PumpSwap + Meteora DAMM v2 only (others 400).
  - E5 trades: `include_anomalous`, `trading_period` (1d|7d|30d), `per_page` 1–300 are Analyst-only; attribute `is_anomalous`.
  - E4 top holders: `data.attributes.holders[]` with `percentage` string; max 40 on Solana.
- 2026-12-03 · Receipt wallet is created by the owner, not by me. · Passing a generated secret key to Vercel needs it in my context; the sandbox denied reading it and I did not work around that. Owner generates the wallet, sets `RECEIPT_SECRET_KEY` in Vercel, funds it. I only need the public address.
- 2026-12-03 · E6 DEX ids `pumpswap` and `meteora-damm-v2`: confirmed by the X1 run (only those returned 200).
- 2026-12-03 · Retry-on-view only for failed receipts or ones stuck >90 s, so status polling can't double-send memos.
- 2026-12-03 · Browser Verify uses the public Solana RPC for the receipt's network (CORS-enabled), not the server's RPC URL.
- 2026-12-03 · Home-page sample uses illustrative promotion text with a real token (BONK) and says so. No fabricated "real example".
- 2026-12-03 · Next.js 16 / React 19 / vitest 5 / zod 4 installed as latest at build time; pinned by package-lock.
- 2026-12-03 · CoinGecko key stored as a Vercel **sensitive** env var (Production + Preview) and as a network-proxy credential for this cloud environment. No copy in any file. Local scripts run with `CG_PRO_API_KEY=proxy-injected NODE_USE_ENV_PROXY=1`, so Node fetch goes through the injecting proxy.
- 2026-12-03 · X1 gate applied literally: R-DEV disabled. Owner chose a pre-registered retest (X1b, protocol committed in 8736041 before running). X1b passed 40/40, so R-DEV is on (`DISABLE_R_DEV=1` turns it off). It is enabled for all tokens, not only memecoins: a missing field already gives Can't verify, so a token filter would add code without changing any verdict.
- 2026-12-04 · Default extractor is deterministic pattern matching (`lib/extract/patterns.ts`), not an LLM. · Owner has no budget for an Anthropic key. Spans are regex matches, so they are verbatim by construction, and with no model there is no prompt-injection surface. Trade-off: less tolerant of unusual wording; T-02 (≥90% on the X3 corpus) decides whether it is good enough. The forced-tool Claude extractor stays in `lib/extract/index.ts` and is used automatically if `LLM_API_KEY` is set.
- 2026-12-04 · Extraction LLM is **OpenAI** (`gpt-5.4-mini`, Responses API, one strict function tool forced with `tool_choice`), not Anthropic. · Owner's choice: they have an OpenAI key, no Anthropic budget. Docs checked on developers.openai.com (function-calling guide, model page: $0.75/$4.5 per 1M tokens, about $0.001 per check). Order: OPENAI_API_KEY → OpenAI; LLM_API_KEY → Anthropic; neither → patterns.
- 2026-12-04 · If the LLM fails after its one retry, the check falls back to the pattern extractor instead of failing with EXTRACTION_FAILED. · A check still completes, verdicts still come only from rules, and the card's new `extractor` field (inside the hash) records which extractor produced the claims.
- 2026-12-04 · Token evidence (S1 authority) always uses mainnet RPC (`SOLANA_DATA_RPC_URL`, default mainnet-beta). `SOLANA_NETWORK` now only chooses where receipts are written. · First live preview check returned NOT_A_MINT because it queried devnet for a mainnet token.
- 2026-12-04 · Production temporarily writes receipts to **devnet** (owner has no SOL yet). Cards label the network. Switch `SOLANA_NETWORK=mainnet-beta` once the wallet is funded; DoD still needs one mainnet receipt.
- 2026-12-04 · Extraction prompt now tells the model to list off-chain claims as `other`. · First live check dropped "CEX listing next week"; spec says such claims are shown as Can't verify, not ignored.
- 2026-12-04 · Receipt wallet: throwaway keypair generated by me at the owner's explicit request. Public address `CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m`. Secret stored only in Vercel `RECEIPT_SECRET_KEY` as an **encrypted** (owner-revealable) variable, not "sensitive", because the owner wants to retrieve it later. Memo-only; holds minimal SOL.
- 2026-12-04 · Visual redesign: a "fact-check docket" identity (ruled paper, Instrument Serif headlines, Geist text and mono, verdict stamps, a dark receipt seal), replacing the spec's plain Inter sheet. · Owner asked for a distinctive, hackathon-grade UI. Kept from the spec: light background, one accent (blue), verdicts as icon + word + colour, attribution on every data screen, 44 px targets, mobile first. Home shows a feed of real recent checks from the database, nothing illustrative.
- 2026-12-04 · Local dev without DATABASE_URL uses an in-memory store (never in production), so the UI can be run and screenshotted without credentials.
