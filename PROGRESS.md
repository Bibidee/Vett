# Progress — 5 Dec 2026

**Live:** https://the-vett.vercel.app · [@VettCheckBot](https://t.me/VettCheckBot) · rules 2.2.0 · receipts on Solana **mainnet** · 253 unit tests, 22 Playwright tests, 0 axe violations (7 pages × desktop and mobile).
**Deadline:** 15 Dec 2026, 23:59 UTC (10 days left).

## Done

**Verification engine**
- Claim-level checks with fixed, versioned rules: liquidity locked / burned / not removed, mint and freeze authority, developer and top-10 holding, holder count, **market cap / FDV, token age, launchpad graduation** (rules 2.2.0).
- The model only extracts claims; a deterministic guard re-reads every claim (negation, promises, questions, other-token wording, verbatim spans). Missing or stale data can only give Can't verify.
- Audit (26 findings, AUDIT.md) fully remediated, including the exact-scope liquidity-lock rule and the drained-pool finding (reproduced with RPC-confirmed removals, RESEARCH.md Finding 3).

**Receipts**
- Receipt v2 sealed on Solana (leased, idempotent, signer-bound). Strict 12-step verification in the browser and by CLI; it fails closed. **Mainnet live since 5 Dec**, two receipts independently verified FINALIZED.
- "Break it": tamper with a real sealed card in the browser and see which check catches it.

**Product**
- Wallet case files: read-only connect (Phantom, Solflare, Backpack, any Wallet Standard wallet; mobile links; paste an address), holdings priced with Coingecko, a case file per token.
- Paste a link or a pool address (Pump.fun, Axiom, Dexscreener, GMGN-style…): resolved to the token; a venue label says where it launched, where it trades and whether it graduated.
- Claim History (rechecks over time) and the Shill Ledger (cohorts, dedupe, denominators, intervals, JSON/CSV).
- New design and a dot-matrix hero drawn from real data. Text with no onchain claims now says "nothing checkable" instead of stamping every sentence.

**Telegram**
- `/start` welcome with an inline menu (3 buttons), callback handling, graceful stale callbacks and stray messages, group-safe. `/check` unchanged. `/check <address or link>` returns the token case file. Every Can't verify line says why.
- Production webhook fixed (it only delivered `message`, now also `callback_query`) and moved to the production URL.

**Quality and security**
- CI (typecheck, unit, build, audit, e2e, gitleaks 8.30.0 with a scoped allowlist). No secrets in the repo, history or client bundles. Budgets, rate limits, size caps, update dedupe, constant-time secret compares.
- Research protocol pre-registered; sweep 1 (394 tokens): 0 of 212 listing descriptions contain a checkable claim (Finding 1). Corpus import and scoring pipeline built and tested on synthetic rows only.

## Left to do

**Only you can do these** (OWNER_ACTIONS.md has the exact steps)
1. Read the contest FAQ and rules in a browser (the page loads its details with JavaScript; I could not read it).
2. Collect **40+ real public Telegram / X promotions** into `research/corpus-template.csv`. Without them there are no precision, recall or agreement numbers.
3. One independent reviewer re-annotates about 15 claims.
4. Real-device tests: `/start`, buttons and `/check` in a private chat **and** the Vett group; connect Phantom or Solflare on a laptop; try the phone deep links.
5. Three or more people who haven't seen Vett try it unaided.
6. Read Coingecko's API terms page (it blocks automated access).
7. Record the demo video (DEMO.md) and submit on Superteam Earn before the deadline.
8. After the hackathon: rotate the keys that appeared in chat.

**I do once the corpus arrives**
- Import and submit it as `collected_public`, annotate, score extraction precision and recall and verdict agreement, fill the Ledger's research cohort, update RESEARCH.md and the FINAL_AUDIT score. No research number exists until then, and none is estimated.

**Optional, not promised**
- "Launched today" and other no-number ages; price-move claims ("up 300%", ambiguous timeframe); checking that an X post exists (needs the paid X API); a dedicated Solana RPC for scale; an external security audit; a linter.

## Known limits
Verdicts are only as good as Coingecko's data. Holder data is beta. Market values move, so a market-cap claim is compared with a 7-day range. Off-chain claims are never checked. The wallet connect and the Backpack phone link are untested on real devices. The Shill Ledger holds mostly builder tests so far and says so.
