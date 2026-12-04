# Progress
**Done:** repo hygiene + gitleaks CI; scaffold; rules v1 + boundary tests; evidence client; extractor; card hash; receipts; orchestrator; API-01/02; web UI (home, card, method, Verify); Telegram handler; 50 unit tests; production build green; Vercel project `vett` linked to the repo.
**Doing:** waiting on secrets (see NEEDS YOU).
**Done (3 Dec, later):** CoinGecko key stored (Vercel sensitive + proxy credential); X1 run, FAIL on dev holding 75% → R-DEV off; X2 pass; T-06 live pass.
**Done (4 Dec):** free pattern extractor; OpenAI extractor (key in Vercel) with pattern fallback; Telegram bot @VettCheckBot token, webhook secret, IP salt in Vercel.
**Live (4 Dec):** https://vett-orcin.vercel.app, with the @VettCheckBot webhook connected. Production deployment protection was changed to previews only so the public site and Telegram can reach it.
**Blocked:** Neon DB (owner: Vercel → Storage → Neon), devnet SOL for receipt wallet CaHWV4Jw…W55m (owner: faucet.solana.com); merge to main for production (owner OK pending).
**Next:** owner decision on R-DEV; X4 hand-check of near-zero locked % on PumpSwap; set env vars; db push; deploy; Playwright E2E; T-11 on devnet; real-group checks; P1 only after P0 is live.
