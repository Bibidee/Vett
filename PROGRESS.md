# Progress (4 Dec 2026, evening)

**Live:** https://vett-orcin.vercel.app · @VettCheckBot · rules 2.0.0 · receipts v2 on devnet.

**Done**
- Audit (AUDIT.md) and full remediation of critical/high findings: rules 2.0.0, semantic extraction + guard, strict evidence, token identification.
- Provenance (promotions, source kinds, unlisted), Claim History (/p/{id}, recheck), Shill Ledger v2 (cohorts, dedupe, denominators, CI, CSV/JSON).
- Receipts v2 (leased, idempotent, signer-bound), strict browser + CLI verification (12-step, FINALIZED on real receipts).
- Security: size caps, budgets, Telegram dedupe/threading, gitleaks full-history clean, client bundle clean.
- Tests: 158 unit/integration (PGlite Postgres), 12 Playwright; CI (typecheck, tests, build, audit, e2e, gitleaks).
- Research: protocol pre-registered; sweep 1 (394 tokens) → Finding 1.

**Blocked on owner** (OWNER_ACTIONS.md): mainnet funding (0.003 SOL), social promotion corpus (40+), independent reviewer, real Telegram groups, independent users, Coingecko terms check, demo video + submission.

**Next (agent)**: run the corpus through Vett as soon as it arrives; score extraction/verdicts per METHODOLOGY §B6; switch production receipts to mainnet after funding; publish RESEARCH.md results.
