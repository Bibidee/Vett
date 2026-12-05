# Demo script (3:00)

Record only real product behaviour. If a live API fails while recording, show a previously recorded real run and label it with its date. Never stage a fake promotion as a real one: if the promotion shown is a builder test, say so on screen.

| Time | What to show | What to say (approx.) |
|---|---|---|
| 0:00–0:20 | Home page. The dot-matrix hero turns "LP LOCKED / NO LP REMOVED / 5K HOLDERS" into the real price line of a real token, then a red drop: $206k of liquidity pulled. | "Shills make promises. The chain keeps receipts. This token's promo said LP locked. The chain shows $206k pulled." |
| 0:20–0:55 | A genuine public promotion (with the admin's permission) in the Vett Telegram group: reply `/check`. The bot answers under the promotion with ✓ / × / ? lines, the reason for each Can't verify, the read time and a link. | "Vett reads the claims, not the hype. A model only extracts; fixed rules decide, and every Can't verify says why." |
| 0:55–1:25 | Open the card: "says vs shows", expand the contradicted line (claimed vs actual on a number line, the Coingecko path and read time, limitations), the token snapshot, the venue line ("Launched on Pump.fun · trades on PumpSwap · graduated"). | "Every number has a source and a time. When the data can't prove something, Vett says so instead of guessing." |
| 1:25–1:55 | Home → **Break it**: verify the real card, then flip a verdict and inflate a number: the exact check that catches each. Open the Solscan link (mainnet). Optional: `node scripts/verify-receipt.mjs 01M92DTT2EBVP62N596RZW485N` in a terminal. | "The card's hash is on Solana. Try to cheat: it's caught, in your own browser." |
| 1:55–2:30 | **Connect wallet** (Phantom, Solflare or Backpack; read-only) → case files for every token held, then open one: the seven common promises tested against the data. Mention `/check <address>` in Telegram returns the same case file. | "Connect a wallet and Vett opens a case file on everything you hold. Read-only, nothing to sign." |
| 2:30–3:00 | Shill Ledger (cohorts, denominators, "early data"), then the Coingecko endpoints table in the README. | "Scanners score tokens. Vett checks what people say about them, with Coingecko's long-tail onchain data, and keeps the record." |

## Backup demo case: the drained pool (real token, builder-written text)
If no genuine promotion is available, use this and say on screen that the promotion text was written by the builder; the token, pool, removal and verdicts are real (RESEARCH.md Finding 3).
- Card (receipt finalized on **mainnet**): https://the-vett.vercel.app/c/01M92DTT2EBVP62N596RZW485N · tx 4smNchhK…PidA4k · history: /p/01M91A4BK1E052G4WBH3CCFEY5.
- Point at: "LP locked 100%" → Can't verify (the pool holds about $0.000001; a 100% lock of an empty pool proves nothing) and "no LP removed" → Contradicted ($206,063.51 removed on 3 Dec, Solscan link in the evidence).
- Line: "Coingecko's locked figure says 100%. The pool is empty. Vett refuses to call that Supported, and shows you the removal instead."

## Checklist before recording
- Production is on mainnet receipts; the card shown has a finalized receipt.
- The promotion is real and public, or labelled as a builder test on screen.
- The Coingecko attribution is visible in every shot that shows data.
- The Telegram group scene is recorded with the admin's permission, and the promoter's handle is not shown.
- Say "point-in-time data, not investment advice" once.
