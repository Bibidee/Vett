# Demo script (3:00) — follows the directive's §17 structure

Record only real product behaviour. If a live API fails during recording, show a previously recorded real run and label it with its date. Never stage a fake promotion as a real one: if the promotion shown is a builder test, say so on screen.

| Time | What to show | What to say (approx.) |
|---|---|---|
| 0:00–0:25 | A genuine public promotion in a Telegram group (with the admin's permission) or on X: "LP burned, dev holds 0%, 5k holders, renounced". | "Every day, Solana groups are full of claims like this. Nobody checks them." |
| 0:25–0:55 | Reply `/check` to it. The bot replies under the promotion with ✓/×/? lines, read time, rules version and a link. | "Vett reads the claims, not the hype. A model only extracts; fixed rules decide." |
| 0:55–1:25 | Open the card. Show "Says → stamp → Shows" rows; expand the contradicted one: claimed vs chain number line, Coingecko path, read time, limitations; the token snapshot and holder distribution. Point at "LP burned → Can't verify: burning can't be proven from the data". | "Every number has a source and a time. When the data can't prove something, Vett says so instead of guessing." |
| 1:25–1:50 | Click **Verify receipt in my browser**: the 12 steps tick through (network, success, Memo program, signer, finalized). Open Solscan. Optionally run `node scripts/verify-receipt.mjs <id>` in a terminal. | "The card is hashed and sealed on Solana. Anyone can prove it wasn't edited, from their own browser or terminal." |
| 1:50–2:30 | Click **Claim history** → Re-check: the new snapshot and "what changed" labels. Then open the Shill Ledger: cohorts, denominators, intervals; and RESEARCH.md Finding 1 ("0 of 212 listing descriptions contain the claims shills make"). | "Vett keeps a record over time, and the Ledger turns checks into research, with sample sizes, never hype." |
| 2:30–3:00 | Home page: the scanner replaying a real check; the Coingecko endpoints table in the README. | "Scanners score tokens. Vett checks what people say about them, using Coingecko's long-tail onchain data and Solana for proof." |

Checklist before recording: production on mainnet receipts if funded (otherwise say "devnet" on screen); the promotion is real and public; on-chain attribution visible in every shot showing data.
