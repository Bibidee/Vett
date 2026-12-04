# Progress
**Done:** repo hygiene + gitleaks CI; scaffold; rules v1 + boundary tests; evidence client; extractor; card hash; receipts; orchestrator; API-01/02; web UI (home, card, method, Verify); Telegram handler; 50 unit tests; production build green; Vercel project `vett` linked to the repo.
**Doing:** waiting on secrets (see NEEDS YOU).
**Done (3 Dec, later):** CoinGecko key stored (Vercel sensitive + proxy credential); X1 run, FAIL on dev holding 75% → R-DEV off; X2 pass; T-06 live pass.
**Done (4 Dec):** free pattern extractor; OpenAI extractor (key in Vercel) with pattern fallback; Telegram bot @VettCheckBot token, webhook secret, IP salt in Vercel.
**Receipts (4 Dec):** wallet funded on devnet; first receipt confirmed and verified (T-11 pass).
**Live (4 Dec):** https://vett-orcin.vercel.app, with the @VettCheckBot webhook connected. Production deployment protection was changed to previews only so the public site and Telegram can reach it.
**Done (4 Dec, late):** token snapshot + charts on cards, claimed-vs-chain number lines, Shill Ledger (P1) live; production check 01M90TFT1PVMVDVJ5AD89EZ243 sealed and browser-verified.
**Blocked:** Neon DB (owner: Vercel → Storage → Neon), mainnet receipt (needs ~0.002 SOL on CaHWV4Jw…W55m, later).
**Next:** owner decision on R-DEV; X4 hand-check of near-zero locked % on PumpSwap; set env vars; db push; deploy; Playwright E2E; T-11 on devnet; real-group checks; P1 only after P0 is live.
