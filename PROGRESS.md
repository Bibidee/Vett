# Progress (4 Dec 2026, evening)

**Live:** https://the-vett.vercel.app · @VettCheckBot · rules 2.2.0 · receipts v2 on devnet.

**Done**
- 5 Dec: Telegram /start welcome with inline menu and callback handling; production webhook fixed to deliver callback_query (it was message-only); command list set. 248 unit tests (incl. the real webhook route with a fake Telegram), 22 e2e. Real-device test of /start and the buttons in a private chat and the group is the owner's step (OWNER_ACTIONS).
- 5 Dec: rules 2.2.0 (market cap / FDV, token age, graduation: any launchpad Coingecko indexes); paste links (Pump.fun, Axiom, Dexscreener, GMGN, Birdeye, Solscan, Fomo or any text with a token or pool address); venue label (launched on / trades on / graduated). 216 unit tests, 22 e2e.
- 5 Dec: wallet case files (Wallet Standard connect: Phantom, Solflare, Backpack, any registered wallet; mobile links; paste-address), token case files, redesign, dot-matrix hero from real data, "Break it" tamper lab, mainnet browser-verification relay. 175 unit tests, 18 e2e, axe 0 violations on 7 pages × 2 viewports.
- Audit (AUDIT.md) and full remediation of critical/high findings: rules 2.0.0, semantic extraction + guard, strict evidence, token identification.
- Provenance (promotions, source kinds, unlisted), Claim History (/p/{id}, recheck), Shill Ledger v2 (cohorts, dedupe, denominators, CI, CSV/JSON).
- Receipts v2 (leased, idempotent, signer-bound), strict browser + CLI verification (12-step, FINALIZED on real receipts).
- Security: size caps, budgets, Telegram dedupe/threading, gitleaks full-history clean, client bundle clean.
- Tests: 170 unit/integration (PGlite Postgres), 12 Playwright; axe-core 0 violations (5 pages × 2 viewports); CI (typecheck, tests, build, audit, e2e, gitleaks).
- Research: protocol pre-registered; sweep 1 (394 tokens) → Finding 1; Finding 3 (drained pools) reproduced with RPC confirmation; corpus import/scoring pipeline ready (no corpus yet).
- Final validation pass (FINAL_AUDIT §14): fail-closed verifier, exact-scope lock rule 2.1.0, scoped gitleaks allowlist.

**Blocked on owner** (OWNER_ACTIONS.md): mainnet funding (0.003 SOL), social promotion corpus (40+), independent reviewer, real Telegram groups, independent users, Coingecko terms check, demo video + submission.

**Next (agent)**: run the corpus through Vett as soon as it arrives; score extraction/verdicts per METHODOLOGY §B6; switch production receipts to mainnet after funding; publish RESEARCH.md results.
