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
