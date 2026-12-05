# METHODOLOGY

Two parts: how a single check is decided (§A, implemented in code), and how the research corpus is collected and evaluated (§B). §B was committed **before** any corpus item was collected; its git commit time is the pre-registration record. Changes after collection starts are appended as dated amendments, never edited in place.

## A. How a check is decided (rules 2.2.0)

1. **Extraction.** OpenAI `gpt-5.4-mini` with one strict, forced tool (`record_claims`), or the deterministic pattern extractor if the model fails. The model sees only the promotion text. Every claim keeps its exact span and offsets.
2. **Guard.** A deterministic analyser re-reads every span: modality (asserted / question / future / hypothetical / reported), negation, operator words, subject (developer wallet / team / insiders), other token addresses or tickers, and whether the claimed number is literally written. A model can make a claim *less* assertive but never more. Disagreement on negation, operator direction or value → `AMBIGUOUS_CLAIM`.
3. **Normalisation** (shown on every card next to the original words):
   - counts: bare numbers are lower bounds ("5k holders" → ≥ 5,000);
   - percentages: bare numbers are approximate ("dev holds 2%" → ≈ 2%);
   - plain "LP locked" → locked ≥ 95% ("substantially all");
   - "100% locked" → = 100% (±1 pp).
4. **Evidence** (Coingecko onchain API + Solana mainnet RPC), each with path, HTTP status and read time. Strict parsing: invalid, negative, out-of-range or future-dated values are unavailable, never zero. The main pool must belong to the mint.
5. **Rules** (`lib/rules`, versions bound in code, golden-tested). Tolerances are documented engineering margins for rounding and reporting granularity, **not** statistical confidence:

| Rule | Supported | Contradicted | Abstains (Can't verify) |
|---|---|---|---|
| R-LIQ-LOCK (2.1.0) | the whole token-wide interval [s·L, s·L + (1−s)·100] meets the claim (≥: −0.5 pp; =: ±1 pp; ≈: ±2 pp), where s = main pool's share of listed liquidity and L its locked % | the whole interval is ≥ 5 pp on the wrong side (≈: ≥ 10 pp) | interval straddles the claim; pool list possibly incomplete (a full page of 20); main reserve < $1,000; a removal in the last 48 h; missing field |
| R-LIQ-BURN, -PERM, -DUR | never | never | always: not verifiable from the data |
| R-LIQ-REM ("no LP removed") | 0 removals, complete pagination, pool created after May 2026 | any remove event | unsupported DEX; incomplete pages; pool older than event history |
| R-DEV | within 0.5 pp of the bound | ≥ 2 pp on the wrong side | team/insider scope; missing fields |
| R-AUTH | valid mint account; field present and explicitly null (or set, for "not revoked") | the opposite | missing or malformed field; not a mint; RPC failure |
| R-HOLD | meets the bound (≈: within 5%) | ≥ 20% on the wrong side | holder data undated, > 24 h old or future-dated (both directions) |
| R-TOP10 | meets the bound (≈: ±2 pp) | ≥ 5 pp on the wrong side | same freshness rule |
| R-MCAP (2.2.0) | market cap (FDV when Coingecko has no verified market cap) meets the claim now (≥, ≤: within 5%; ≈: within 15%) | it does not meet it now **and** the 7-day price range (4 h candles, scaled to today's supply) shows it could not have been true at any point in the window | true earlier in the window but not now; no price history; figure or price missing |
| R-AGE (2.2.0) | the earliest listed pool is at least that old ("at least"); or no older than the claim with the complete pool list ("at most", "about": within 30%, 0.5 h minimum) | the earliest listed pool is older than the claim by more than that margin | the mint may predate its first pool; pool list possibly incomplete (a full page of 20); times missing |
| R-GRAD (2.2.0) | Coingecko's launchpad details say the bonding curve is complete (or not, for "not graduated") | the details say the opposite | no launchpad details for the token |

   Questions, promises, conditionals, reported claims and claims about other tokens are never decided (`NOT_ASSERTED`, `OTHER_TOKEN`).
6. **Freshness and time.** Each evidence value carries its read time; holder data also carries Coingecko's update time and must be ≤ 24 h old for any verdict. Fields without an upstream update time (developer holding, locked %) are stated "as reported at the read time". A verdict describes the data at check time, not at the promotion's publication.
7. **Receipt.** The card (v2: plus the expected signer, network and an evidence manifest) is canonicalised with RFC 8785, hashed with SHA-256 and written as `vett:v2:{checkId}:{hash}` with the SPL Memo program. Verification checks the cluster genesis hash, transaction success, Memo program id, memo format and id, the hash, the signer registry and the signer bound in the card, and commitment. A receipt proves integrity, not correctness of upstream data.

## B. Research protocol: "The State of Solana Shilling"

**Question.** How accurately are Solana long-tail tokens promoted, and which kinds of promotional claim can available onchain evidence verify?

### B1. Source (collected cohort)
Token self-descriptions published on token listings and returned by Coingecko's onchain `GET /onchain/networks/solana/tokens/{address}/info` (`description` field). These are public, promotional texts written for the token's listing (unvetted by Coingecko unless GT Verified), and they are attributable: each item links to its public GeckoTerminal token page. They are a different genre from Telegram/X shills; findings are reported as findings about **listing descriptions**, not about all promotion. Owner-collected Telegram/X promotions, if added, are a separate cohort (`collected_public`, platform recorded) and are reported separately.

### B2. Sampling frame and period
- Frame: base tokens of Solana pools returned by `new_pools` (pages 1–10), `trending_pools` (pages 1–5) and `pools?sort=h24_volume_usd_desc` (pages 1–10), read in that order. This is a convenience sample of currently visible tokens, not a random sample of all Solana tokens.
- Period: collection runs from the commit date of this file until 12 Dec 2026, in one or more sweeps; each item records its collection time.
- Every sampled token is recorded in the denominator log (`research/frame.jsonl`), including those without a description, so the share of listings that make checkable claims is itself reported.

### B3. Eligibility
A sampled token's description is **eligible** if:
1. it is non-empty, at least 20 characters, and in English or mostly Latin script;
2. the pattern extractor finds at least one non-`other` claim candidate (a pre-specified keyword screen: liquidity / LP, dev / team holding, mint / freeze / renounced, holders, top 10).

The screen is applied blind to outcomes: no verdict, price or reputation is consulted before inclusion. Wrapped assets, stablecoins and the SOL/USDC/USDT quote tokens are excluded.

### B4. Duplicates
- One item per token address (first sighting kept).
- Descriptions with the same normalised text for different tokens (template reuse) are kept as separate promotions but counted once in Ledger rates (normalised fingerprint), and the number of templates is reported.

### B5. Verification protocol
Each eligible item is submitted once through the production API as `source_kind = collected_public`, `platform = geckoterminal_listing`, `source_url = https://www.geckoterminal.com/solana/tokens/{address}`, with its collection time. Rechecks, if any, are reported separately (Claim History), never mixed into first-check rates.

### B6. Annotation and evaluation
- **Split:** items are assigned to *development* (used to inspect failures) or *held-out* (never inspected before scoring) by the parity of the first hex digit of SHA-256(token address): even → held-out. No rule or prompt change is tuned on held-out items; any rule change bumps the rule version and is re-scored on held-out.
- **Extraction annotation:** for ≥ 50 held-out claims, the gold set lists each factual claim span, type, operator, value, negation and modality. Measured separately for the LLM and the pattern extractor: precision, recall, numeric/operator accuracy, modality accuracy, token-attribution accuracy.
- **Verdict agreement (X4):** for ≥ 20 decided claims, the evidence is re-read by hand from the stored manifest and the public GeckoTerminal / Solscan pages, and the human verdict is compared with Vett's. Report agreement, false-Supported and false-Contradicted counts.
- **Annotator disclosure:** the first annotation pass is done by the builder's AI assistant and is labelled as such. Independence requires a human reviewer on a subset (OWNER_ACTIONS.md); until then results are reported as *not independently reviewed*.
- **Targets** (acceptance targets, not expected outcomes): extraction precision ≥ 95%, recall ≥ 90%; verdict agreement ≥ 95% on decided claims; zero false Contradicted in the adversarial suite.

### B7. Reporting
RESEARCH.md reports actual numbers with denominators, Wilson 95% intervals (assumptions stated), coverage (decided ÷ factual claims), contradiction rate among decided and among all factual claims, reasons for Can't verify, and failures. Can't verify is never counted as false. No generalisation beyond the sampling frame. Every finding links to the Ledger JSON/CSV and to individual cards.

### B8. Exclusions and limits
Excluded: non-Solana tokens, quote/stable tokens, descriptions that only restate the name. Limits: listing descriptions may be stale relative to the check time (publication time is unknown for listing text; checks state this); Coingecko holder data is beta; locked % is a daily, main-pool figure; the frame over-represents currently active tokens.

### Amendments
- **A3 (5 Dec 2026, rules only, before any corpus item):** rules 2.2.0 add R-MCAP, R-AGE and R-GRAD for claims about market cap, token age and launchpad graduation, using Coingecko's token-level (`tokens/multi`) and pool-list data. Design choices fixed before any social corpus exists: (1) a bare amount with no market-cap word ("already at 1 million") is never a market-cap claim; (2) a sentence that points at another token ("the other variant", "the original", "a copy") is ambiguous and not decided; (3) because market values move and promotions are older than checks, a market-cap claim that fails now is Contradicted only if the 7-day range shows it could not have been true earlier; (4) age is measured from the earliest listed pool, so only "older than" is provable without the complete pool list. Existing rules are unchanged. No corpus item existed when this changed.
- **A0 (4 Dec 2026, rules only, before any corpus item):** R-LIQ-LOCK 2.1.0 replaces the "main pool ≥ 50% of liquidity" shortcut with exact token-wide bounds (§A table). No corpus item existed when this changed.
- **A1 (4 Dec 2026, after sweep 1).** Sweep 1 sampled 394 tokens: 182 had no or short descriptions, 212 had descriptions, **0 were eligible** (no claim candidate). A keyword audit of all 212 (`research/screen-audit.txt`) found 18 descriptions mentioning liquidity/holders/burn/tax, all descriptive (e.g. "deep liquidity across exchanges", supply-burn events), none a checkable onchain safety claim. The screen was not changed. Conclusion: listing descriptions are not a source of promotional safety claims, so §B1's collected cohort must come from social promotions (Telegram/X), which this build cannot collect lawfully or without logins. That collection is an owner action (OWNER_ACTIONS.md); its items enter as `collected_public` with platform and source URL, under the same §B3–B7 rules.
- **A2 (4 Dec 2026, before any social corpus item): import and scoring procedure.** Owner-collected promotions enter only through `research/corpus-template.csv` → `scripts/research/import.ts` (dry run by default; `--submit` sends eligible rows as `collected_public`). The import applies §B3–B4 unchanged (pattern screen, one row per source URL, normalised-text reposts ineligible), redacts `@handles` and `t.me/<user>` links, assigns the §B6 split by SHA-256 parity of the token address, and writes an auditable run log under `research/runs/<runId>/`. `scripts/research/score.ts` scores `research/annotation-sheet.csv` against the sealed cards: a predicted claim matches a gold claim when the type is equal and the spans overlap (one-to-one, greedy); claims of type `other` are excluded; verdict agreement uses only rows with a `human_verdict`, and a gold claim Vett did not extract counts as "missed", not as agreement. Default scoring split: held-out. The pipeline was tested only with synthetic rows (tests/unit/research.test.ts) and one builder demo card; no research number has been produced by it.
