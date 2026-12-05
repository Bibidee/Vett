# OWNER_ACTIONS — things only the owner can do

Each item: the exact action, why it's needed, and what stays blocked until it's done. Everything else is done or I do it without you. Deadline: **15 Dec 2026, 23:59 UTC**.

## Open

| # | Action | Why | Blocks |
|---|---|---|---|
| 1 | **Read the contest page and FAQ** in a browser: https://superteam.fun/earn/hackathon/long-tail ("Who can take part", "Can I submit something I built before", submission requirements). Tell me if anything conflicts with what we built. | The page loads its details with JavaScript; I could not read the rules from the sandbox. | Eligibility and submission checklist |
| 2 | **Collect 40+ real public promotions** (target 100+). From public Telegram groups or X posts about Solana tokens: one row per post in `research/corpus-template.csv` (platform, post link, date, token address, exact text), or send them in a note and I fill it. Include ordinary ones, not only suspicious ones. No private DMs, no members' names. | Listing descriptions contain no checkable claims (RESEARCH.md Finding 1), so the research corpus has to come from social promotions, which I cannot collect from the sandbox. | Research numbers (precision, recall, agreement), the Ledger's research cohort |
| 3 | **One independent reviewer** (anyone but the builder) re-annotates about 15 claims from the corpus with `research/annotation-sheet.csv`. About 20 minutes. | Agreement numbers stay "not independently reviewed" until a human other than the builder checks a subset. | Independent annotation |
| 4 | **Try the Telegram bot as a person**, in a private chat and in the Vett group: `/start`, each of the three buttons and the back buttons, `/check <promotion text>`, `/check <token address>`, and reply `/check` to a promotion in the group. If anything misbehaves, the operator endpoint `GET /api/telegram/setup` shows the webhook's last error. | I can only test with a fake Telegram; real clients and groups are the final test. | Real-group Telegram test (T-13) |
| 5 | **Connect a wallet once on a laptop** (Phantom or Solflare) on the website, and open a case file. On a phone, try "open in Phantom / Solflare / Backpack". | The test browser has no wallet extension. The Backpack link format could not be confirmed. | Real-wallet test |
| 6 | **Ask 3+ people who haven't seen Vett** to check a promo on the site without help, and note what confused them. | Independent usability evidence. | Independent users (T-15) |
| 7 | **Read Coingecko's API terms** at coingecko.com/en/api_terms (the page needs a human check). Confirm that showing per-card values and token names with attribution, plus a claims-and-verdicts CSV export, is fine. | Licensing check for public exports. Current exports exclude raw Coingecko values as a precaution. | Redistribution check |
| 8 | **Record the demo video** (max 3 min, DEMO.md) and **submit** on Superteam Earn before the deadline. | Submission requirement. | Submission |
| 9 | **After the hackathon, rotate the keys pasted in chat** (Coingecko, OpenAI, Telegram bot token via @BotFather `/revoke`) and update them in Vercel. | They appeared in a chat transcript. They are not in the repo or the client bundles, but rotation is good practice. | Security hygiene |

## Done

| Action | When |
|---|---|
| Fund the receipt wallet on mainnet (0.003 SOL to `CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m`). Mainnet receipts are live and two were verified FINALIZED. | 5 Dec 2026 |
| Choose the production domain: https://the-vett.vercel.app (the Telegram webhook points at it). | 5 Dec 2026 |
